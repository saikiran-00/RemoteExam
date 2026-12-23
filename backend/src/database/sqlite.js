const path = require("path")
const fs = require("fs")
const { DatabaseSync } = require("node:sqlite")

const DEFAULT_DB_PATH = path.join(__dirname, "..", "..", "data", "remoteexam.db")

function getDatabasePath() {
  return process.env.DB_PATH || DEFAULT_DB_PATH
}

function openDatabase(dbPath = getDatabasePath()) {
  const dir = path.dirname(dbPath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  const db = new DatabaseSync(dbPath)
  db.exec("PRAGMA foreign_keys = ON;")
  db.exec("PRAGMA journal_mode = WAL;")
  initSchema(db)
  return db
}

function ensureColumn(db, tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all()
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`)
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'faculty', 'student')),
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      subject_ids_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exams (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      type TEXT NOT NULL DEFAULT 'MCQ',
      status TEXT NOT NULL DEFAULT 'active',
      is_published INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      question_text TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      correct_answer TEXT NOT NULL,
      marks INTEGER NOT NULL DEFAULT 1,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exam_assignments (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      department_id TEXT REFERENCES departments(id) ON DELETE CASCADE,
      assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      assigned_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exam_attempts (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'in_progress',
      started_at TEXT NOT NULL,
      submitted_at TEXT,
      expires_at TEXT,
      focus_violations INTEGER NOT NULL DEFAULT 0,
      security_events_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS student_answers (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      selected_answer TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(attempt_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS proctoring_events (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS results (
      id TEXT PRIMARY KEY,
      submission_id TEXT UNIQUE,
      attempt_id TEXT REFERENCES exam_attempts(id) ON DELETE SET NULL,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score REAL NOT NULL DEFAULT 0,
      total_marks REAL NOT NULL DEFAULT 0,
      percentage REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'graded',
      published INTEGER NOT NULL DEFAULT 1,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS question_bank (
      id TEXT PRIMARY KEY,
      question_text TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'MCQ' CHECK (question_type IN ('MCQ', 'TRUE_FALSE')),
      options_json TEXT NOT NULL DEFAULT '[]',
      correct_answer TEXT NOT NULL,
      marks INTEGER NOT NULL DEFAULT 1,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      topic TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
      explanation TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS liveness_challenges (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      challenges_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'expired')),
      expires_at TEXT NOT NULL,
      completed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proctoring_reviews (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL UNIQUE REFERENCES exam_attempts(id) ON DELETE CASCADE,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'not_reviewed' CHECK (status IN ('not_reviewed', 'no_action', 'further_review', 'resolved')),
      notes TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subject_enrollments (
      id TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      enrolled_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      enrolled_at TEXT NOT NULL,
      UNIQUE(subject_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_role TEXT NOT NULL DEFAULT 'all',
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      semester TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT '',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      expires_at TEXT,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'General',
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Normal',
      status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved', 'Closed')),
      admin_reply TEXT NOT NULL DEFAULT '',
      replied_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)

  ensureColumn(db, "exams", "instructions", "TEXT NOT NULL DEFAULT ''")
  ensureColumn(db, "exams", "start_time", "TEXT")
  ensureColumn(db, "exams", "end_time", "TEXT")
  ensureColumn(db, "exams", "passing_marks", "REAL NOT NULL DEFAULT 0")
  ensureColumn(db, "exams", "access_code", "TEXT")
  ensureColumn(db, "exams", "max_attempts", "INTEGER NOT NULL DEFAULT 1")
  ensureColumn(db, "exams", "randomize_questions", "INTEGER NOT NULL DEFAULT 0")
  ensureColumn(db, "exams", "shuffle_options", "INTEGER NOT NULL DEFAULT 0")
  ensureColumn(db, "exams", "negative_marking", "REAL NOT NULL DEFAULT 0")
  ensureColumn(db, "exams", "proctoring_config_json", "TEXT NOT NULL DEFAULT '{}'")
  ensureColumn(db, "exam_attempts", "question_order_json", "TEXT NOT NULL DEFAULT '[]'")
  ensureColumn(db, "exam_attempts", "option_order_json", "TEXT NOT NULL DEFAULT '{}'")
  ensureColumn(db, "exam_attempts", "last_heartbeat", "TEXT")
  ensureColumn(db, "exam_attempts", "termination_reason", "TEXT")
  ensureColumn(db, "users", "semester", "TEXT NOT NULL DEFAULT ''")
  ensureColumn(db, "users", "section", "TEXT NOT NULL DEFAULT ''")
  ensureColumn(db, "users", "deleted_at", "TEXT")
  ensureColumn(db, "results", "original_score", "REAL")
  ensureColumn(db, "results", "modified_score", "REAL")
  ensureColumn(db, "results", "modification_reason", "TEXT")
  ensureColumn(db, "results", "modified_by", "TEXT")
  ensureColumn(db, "results", "modified_at", "TEXT")
  ensureColumn(db, "results", "deleted_at", "TEXT")
  ensureColumn(db, "results", "grade", "TEXT NOT NULL DEFAULT ''")
  ensureColumn(db, "exams", "attempt_policy", "TEXT NOT NULL DEFAULT 'unlimited'")
  ensureColumn(db, "exams", "scoring_policy", "TEXT NOT NULL DEFAULT 'latest'")
  ensureColumn(db, "exams", "late_start_policy", "TEXT NOT NULL DEFAULT 'cutoff_at_end'")
  ensureColumn(db, "users", "phone", "TEXT NOT NULL DEFAULT ''")
  ensureColumn(db, "users", "avatar_data", "TEXT")
  ensureColumn(db, "student_answers", "revision", "INTEGER NOT NULL DEFAULT 1")
  ensureColumn(db, "student_answers", "last_op_id", "TEXT")
  ensureColumn(db, "audit_logs", "seq_num", "INTEGER")
  ensureColumn(db, "audit_logs", "prev_hash", "TEXT")
  ensureColumn(db, "audit_logs", "record_hash", "TEXT")
  ensureColumn(db, "audit_logs", "hash_version", "TEXT NOT NULL DEFAULT 'v1-sha256'")
  ensureColumn(db, "audit_logs", "is_legacy", "INTEGER NOT NULL DEFAULT 0")
  db.exec(`
    CREATE TABLE IF NOT EXISTS recovery_events (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS privacy_policies (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      published_at TEXT NOT NULL,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS privacy_acknowledgements (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      policy_version TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL,
      UNIQUE(student_id, policy_version)
    );

    CREATE TABLE IF NOT EXISTS investigation_holds (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL UNIQUE REFERENCES exam_attempts(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      placed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS readiness_reports (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      exam_id TEXT REFERENCES exams(id) ON DELETE SET NULL,
      readiness_score INTEGER NOT NULL,
      mandatory_passed INTEGER NOT NULL,
      checks_json TEXT NOT NULL,
      recommendations_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS integrity_appeals (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      explanation TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Reviewed', 'Resolved')),
      admin_decision TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS profile_correction_requests (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requested_changes_json TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
      admin_reason TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
  `)

  const existingMigration = db
    .prepare("SELECT version FROM schema_migrations WHERE version = 1")
    .get()
  if (!existingMigration) {
    db.prepare(
      "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)"
    ).run(1, "initial_remoteexam_v2_schema", new Date().toISOString())
  }
}

module.exports = {
  openDatabase,
  initSchema,
  getDatabasePath,
}
