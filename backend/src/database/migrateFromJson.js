const fs = require("fs")
const path = require("path")
const { openDatabase } = require("./sqlite")

const DEFAULT_JSON_PATH = path.join(__dirname, "..", "..", "data", "database.json")

function migrateJsonToSqlite(jsonPath = DEFAULT_JSON_PATH, dbPath) {
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`JSON database not found at ${jsonPath}`)
  }

  const raw = fs.readFileSync(jsonPath, "utf8")
  const data = JSON.parse(raw)
  const db = openDatabase(dbPath)
  const now = new Date().toISOString()

  const students = Array.isArray(data.students) ? data.students : []
  const exams = Array.isArray(data.exams) ? data.exams : []
  const questions = Array.isArray(data.questions) ? data.questions : []
  const attempts = Array.isArray(data.attempts) ? data.attempts : []
  const submissions = Array.isArray(data.submissions) ? data.submissions : []

  db.exec("BEGIN TRANSACTION;")
  try {
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (
        id, name, email, password_hash, role, department_id, subject_ids_json, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const s of students) {
      const role = ["admin", "faculty", "student"].includes(s.role) ? s.role : "student"
      const status = s.status === "inactive" ? "inactive" : "active"
      insertUser.run(
        String(s.id),
        String(s.name || s.id),
        s.email || null,
        String(s.passwordHash || s.password || ""),
        role,
        s.departmentId || null,
        JSON.stringify(Array.isArray(s.subjectIds) ? s.subjectIds : []),
        status,
        s.createdAt || now,
        s.updatedAt || now
      )
    }

    const insertExam = db.prepare(`
      INSERT OR IGNORE INTO exams (
        id, title, description, duration_minutes, type, status, is_published, created_by, department_id, subject_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const e of exams) {
      insertExam.run(
        String(e.id),
        String(e.title || "Untitled Exam"),
        String(e.description || ""),
        Number(e.durationMinutes) || 60,
        String(e.type || "MCQ"),
        String(e.status || "active"),
        e.isPublished || e.status === "published" ? 1 : 0,
        e.createdBy || null,
        e.departmentId || null,
        e.subjectId || null,
        e.createdAt || now,
        e.updatedAt || now
      )
    }

    const insertQuestion = db.prepare(`
      INSERT OR IGNORE INTO questions (
        id, exam_id, question_text, options_json, correct_answer, marks, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const q of questions) {
      insertQuestion.run(
        String(q.id),
        String(q.examId),
        String(q.question || q.questionText || ""),
        JSON.stringify(Array.isArray(q.options) ? q.options : []),
        String(q.correctAnswer || ""),
        Number(q.marks) || 1,
        q.createdBy || null,
        q.createdAt || now
      )
    }

    const insertAttempt = db.prepare(`
      INSERT OR IGNORE INTO exam_attempts (
        id, exam_id, student_id, status, started_at, submitted_at, expires_at, focus_violations, security_events_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const a of attempts) {
      insertAttempt.run(
        String(a.id),
        String(a.examId),
        String(a.studentId),
        String(a.status || "in_progress"),
        a.startedAt || now,
        a.submittedAt || null,
        a.expiresAt || null,
        Number(a.focusViolations) || 0,
        JSON.stringify(Array.isArray(a.securityEvents) ? a.securityEvents : [])
      )
    }

    const insertResult = db.prepare(`
      INSERT OR IGNORE INTO results (
        id, submission_id, attempt_id, exam_id, student_id, score, total_marks, percentage, status, published, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const sub of submissions) {
      const score = Number(sub.score) || 0
      const total = Number(sub.totalMarks) || Number(sub.totalQuestions) || 0
      const pct = total > 0 ? Math.round((score / total) * 10000) / 100 : 0
      insertResult.run(
        String(sub.id),
        String(sub.id),
        sub.attemptId || null,
        String(sub.examId),
        String(sub.studentId),
        score,
        total,
        pct,
        String(sub.status || "graded"),
        sub.published === false ? 0 : 1,
        sub.submittedAt || now
      )
    }

    db.exec("COMMIT;")
  } catch (err) {
    db.exec("ROLLBACK;")
    db.close()
    throw err
  }

  const counts = {
    users: db.prepare("SELECT COUNT(*) AS c FROM users").get().c,
    exams: db.prepare("SELECT COUNT(*) AS c FROM exams").get().c,
    questions: db.prepare("SELECT COUNT(*) AS c FROM questions").get().c,
    attempts: db.prepare("SELECT COUNT(*) AS c FROM exam_attempts").get().c,
    results: db.prepare("SELECT COUNT(*) AS c FROM results").get().c,
  }

  db.close()
  return {
    source: {
      students: students.length,
      exams: exams.length,
      questions: questions.length,
      attempts: attempts.length,
      submissions: submissions.length,
    },
    migrated: counts,
  }
}

if (require.main === module) {
  const summary = migrateJsonToSqlite()
  console.log("Migration complete:", JSON.stringify(summary, null, 2))
}

module.exports = { migrateJsonToSqlite }
