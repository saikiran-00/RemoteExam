const express = require("express")
const crypto = require("crypto")
const fs = require("fs")
const path = require("path")
const { authenticate, authorizeRoles } = require("../middleware/auth")
const { getDatabasePath } = require("../database/sqlite")
const { verifyAuditChain, appendChainedAudit } = require("../utils/auditChain")
const { groupConsecutiveEvents } = require("../utils/integrityEngine")

function createV3Router(db) {
  const router = express.Router()
  const auth = authenticate(db)

  // =========================================================
  // ANNOUNCEMENTS & NOTIFICATIONS
  // =========================================================
  router.get("/v3/announcements", auth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT a.*, u.name AS author_name
         FROM announcements a
         LEFT JOIN users u ON u.id = a.created_by
         WHERE a.status = 'published'
         ORDER BY a.is_pinned DESC, a.created_at DESC`
      )
      .all()
    res.json({ announcements: rows })
  })

  router.post("/v3/announcements", auth, authorizeRoles("admin", "faculty"), (req, res) => {
    const title = String(req.body?.title || "").trim()
    const body = String(req.body?.body || "").trim()
    if (!title || !body) {
      return res.status(400).json({ message: "Title and body are required." })
    }
    const id = `ann_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO announcements (id, title, body, target_role, department_id, semester, section, is_pinned, status, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`
    ).run(
      id,
      title,
      body,
      String(req.body?.targetRole || "all"),
      req.body?.departmentId || null,
      String(req.body?.semester || ""),
      String(req.body?.section || ""),
      req.body?.isPinned ? 1 : 0,
      req.body?.expiresAt || null,
      req.user.id,
      now
    )
    res.status(201).json({ announcement: { id, title, body, created_at: now } })
  })

  router.delete("/v3/announcements/:id", auth, authorizeRoles("admin"), (req, res) => {
    db.prepare("DELETE FROM announcements WHERE id = ?").run(req.params.id)
    res.json({ deleted: true })
  })

  // =========================================================
  // HELP DESK & SUPPORT TICKETS
  // =========================================================
  router.get("/v3/tickets", auth, (req, res) => {
    const rows =
      req.user.role === "admin"
        ? db
            .prepare(
              `SELECT t.*, u.name AS student_name FROM support_tickets t
               INNER JOIN users u ON u.id = t.student_id ORDER BY t.updated_at DESC`
            )
            .all()
        : db
            .prepare("SELECT * FROM support_tickets WHERE student_id = ? ORDER BY updated_at DESC")
            .all(req.user.id)
    res.json({ tickets: rows })
  })

  router.post("/v3/tickets", auth, authorizeRoles("student"), (req, res) => {
    const subject = String(req.body?.subject || "").trim()
    const description = String(req.body?.description || "").trim()
    const category = String(req.body?.category || "General").trim()
    if (!subject || !description) {
      return res.status(400).json({ message: "Subject and description are required." })
    }
    const id = `tkt_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO support_tickets (id, student_id, category, subject, description, priority, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Normal', 'Open', ?, ?)`
    ).run(id, req.user.id, category, subject, description, now, now)
    res.status(201).json({ ticket: { id, subject, category, status: "Open", created_at: now } })
  })

  router.patch("/v3/tickets/:id", auth, authorizeRoles("admin"), (req, res) => {
    const existing = db.prepare("SELECT * FROM support_tickets WHERE id = ?").get(req.params.id)
    if (!existing) return res.status(404).json({ message: "Ticket not found." })
    const status = ["Open", "In Progress", "Resolved", "Closed"].includes(req.body?.status)
      ? req.body.status
      : existing.status
    const priority = req.body?.priority ? String(req.body.priority) : existing.priority
    const adminReply = req.body?.adminReply !== undefined ? String(req.body.adminReply) : existing.admin_reply
    const now = new Date().toISOString()
    db.prepare(
      "UPDATE support_tickets SET status = ?, priority = ?, admin_reply = ?, replied_by = ?, updated_at = ? WHERE id = ?"
    ).run(status, priority, adminReply, req.user.id, now, existing.id)
    res.json({ updated: true, id: existing.id, status, priority, adminReply })
  })

  // =========================================================
  // SYSTEM HEALTH & MANUAL SQLITE BACKUP
  // =========================================================
  router.get("/v3/system/health", auth, authorizeRoles("admin"), (req, res) => {
    const dbPath = getDatabasePath()
    let dbSizeBytes = 0
    try {
      dbSizeBytes = fs.statSync(dbPath).size
    } catch {
      dbSizeBytes = 0
    }
    res.json({
      status: "healthy",
      version: "3.0.0",
      nodeVersion: process.version,
      uptimeSeconds: Math.floor(process.uptime()),
      dbSizeBytes,
      timestamp: new Date().toISOString(),
    })
  })

  router.post("/v3/system/backup", auth, authorizeRoles("admin"), (req, res) => {
    const dbPath = getDatabasePath()
    const backupDir = path.join(path.dirname(dbPath), "backups")
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true })
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-")
    const backupFile = path.join(backupDir, `remoteexam_${stamp}.db`)
    fs.copyFileSync(dbPath, backupFile)
    res.status(201).json({ backedUp: true, fileName: path.basename(backupFile), createdAt: new Date().toISOString() })
  })

  router.get("/v3/audit/verify", auth, authorizeRoles("admin"), (req, res) => {
    res.json(verifyAuditChain(db))
  })

  // =========================================================
  // PRIVACY-FIRST DATA MANAGEMENT & RETENTION
  // =========================================================
  router.get("/v3/privacy/policy", auth, (req, res) => {
    let policy = db.prepare("SELECT * FROM privacy_policies ORDER BY published_at DESC LIMIT 1").get()
    if (!policy) {
      const id = `pol_${crypto.randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      db.prepare(
        "INSERT INTO privacy_policies (id, version, title, content, published_at) VALUES (?, '1.0', 'RemoteExam Privacy Notice', 'Camera and microphone are processed locally for proctoring; only monitoring events are transmitted.', ?)"
      ).run(id, now)
      policy = db.prepare("SELECT * FROM privacy_policies WHERE id = ?").get(id)
    }
    res.json({ policy })
  })

  router.post("/v3/privacy/policy", auth, authorizeRoles("admin"), (req, res) => {
    const version = String(req.body?.version || "").trim()
    const title = String(req.body?.title || "").trim()
    const content = String(req.body?.content || "").trim()
    if (!version || !title || !content) {
      return res.status(400).json({ message: "Version, title, and content are required." })
    }
    const id = `pol_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare("INSERT INTO privacy_policies (id, version, title, content, published_at, created_by) VALUES (?, ?, ?, ?, ?, ?)").run(
      id,
      version,
      title,
      content,
      now,
      req.user.id
    )
    res.status(201).json({ policy: { id, version, title, content, published_at: now } })
  })

  router.post("/v3/privacy/acknowledge", auth, authorizeRoles("student"), (req, res) => {
    const version = String(req.body?.policyVersion || "").trim()
    if (!version) return res.status(400).json({ message: "policyVersion is required." })
    const now = new Date().toISOString()
    db.prepare(
      "INSERT OR IGNORE INTO privacy_acknowledgements (id, student_id, policy_version, acknowledged_at) VALUES (?, ?, ?, ?)"
    ).run(`ack_${crypto.randomUUID().slice(0, 8)}`, req.user.id, version, now)
    res.json({ acknowledged: true, policyVersion: version })
  })

  router.get("/v3/student/my-data", auth, authorizeRoles("student"), (req, res) => {
    const profile = db
      .prepare("SELECT id, name, email, phone, semester, section, status, created_at FROM users WHERE id = ?")
      .get(req.user.id)
    const attempts = db
      .prepare("SELECT id, exam_id, status, started_at, submitted_at FROM exam_attempts WHERE student_id = ?")
      .all(req.user.id)
    const results = db
      .prepare("SELECT id, exam_id, score, total_marks, percentage, status, submitted_at FROM results WHERE student_id = ? AND published = 1")
      .all(req.user.id)
    appendChainedAudit(db, {
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "EXPORT_PERSONAL_DATA",
      targetType: "user",
      targetId: req.user.id,
    })
    res.json({ exportedAt: new Date().toISOString(), profile, attempts, publishedResults: results })
  })

  router.post("/v3/admin/privacy/holds", auth, authorizeRoles("admin"), (req, res) => {
    const attemptId = String(req.body?.attemptId || "").trim()
    const reason = String(req.body?.reason || "").trim()
    if (!attemptId || !reason) return res.status(400).json({ message: "attemptId and reason are required." })
    const now = new Date().toISOString()
    db.prepare(
      "INSERT OR IGNORE INTO investigation_holds (id, attempt_id, reason, placed_by, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run(`hold_${crypto.randomUUID().slice(0, 8)}`, attemptId, reason, req.user.id, now)
    res.status(201).json({ held: true, attemptId })
  })

  router.get("/v3/admin/privacy/retention-preview", auth, authorizeRoles("admin"), (req, res) => {
    const days = Math.max(0, Number(req.query.days) || 30)
    const cutoff = new Date(Date.now() - days * 86400 * 1000).toISOString()
    const eligibleProctoring = db
      .prepare(
        `SELECT COUNT(*) AS c FROM proctoring_events
         WHERE created_at <= ? AND attempt_id NOT IN (SELECT attempt_id FROM investigation_holds)`
      )
      .get(cutoff).c
    res.json({ days, cutoff, eligibleProctoringEvents: eligibleProctoring })
  })

  router.post("/v3/admin/privacy/cleanup", auth, authorizeRoles("admin"), (req, res) => {
    const days = Math.max(0, Number(req.body?.days) || 30)
    const cutoff = new Date(Date.now() - days * 86400 * 1000).toISOString()
    const info = db
      .prepare(
        `DELETE FROM proctoring_events
         WHERE created_at <= ? AND attempt_id NOT IN (SELECT attempt_id FROM investigation_holds)`
      )
      .run(cutoff)
    appendChainedAudit(db, {
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "PRIVACY_RETENTION_CLEANUP",
      targetType: "proctoring_events",
      details: { days, deletedCount: info.changes },
    })
    res.json({ cleaned: true, deletedProctoringEvents: info.changes })
  })

  // =========================================================
  // EXAMINATION READINESS SIMULATOR
  // =========================================================
  router.post("/v3/readiness/report", auth, authorizeRoles("student"), (req, res) => {
    const checks = req.body?.checks || {}
    const weights = { camera: 30, network: 25, aiModel: 25, microphone: 10, storage: 10 }
    let score = 0
    const recommendations = []

    if (checks.camera === "Passed") score += weights.camera
    else recommendations.push("Enable camera permissions in browser/device settings and ensure no other app is using the camera.")

    if (checks.network === "Passed") score += weights.network
    else recommendations.push("Verify backend connectivity and use a stable Wi-Fi or wired connection.")

    if (checks.aiModel === "Passed") score += weights.aiModel
    else recommendations.push("Ensure local MediaPipe model assets are loaded and WebGL/WASM is supported.")

    if (checks.microphone === "Passed") score += weights.microphone
    else recommendations.push("Check microphone input device and grant audio permission if required.")

    if (checks.storage === "Passed") score += weights.storage
    else recommendations.push("Enable browser localStorage/IndexedDB for offline answer recovery.")

    const mandatoryPassed =
      checks.camera === "Passed" && checks.network === "Passed" && checks.aiModel === "Passed"

    const id = `rdyrep_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO readiness_reports (id, student_id, exam_id, readiness_score, mandatory_passed, checks_json, recommendations_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user.id,
      req.body?.examId || null,
      score,
      mandatoryPassed ? 1 : 0,
      JSON.stringify(checks),
      JSON.stringify(recommendations),
      now
    )

    res.status(201).json({
      id,
      readinessScore: score,
      mandatoryPassed,
      recommendations,
      createdAt: now,
    })
  })

  router.get("/v3/admin/readiness-analytics", auth, authorizeRoles("admin"), (req, res) => {
    const reports = db
      .prepare(
        `SELECT rr.*, u.name AS student_name FROM readiness_reports rr
         INNER JOIN users u ON u.id = rr.student_id ORDER BY rr.created_at DESC LIMIT 100`
      )
      .all()
    res.json({ reports })
  })

  router.get("/v3/student/practice-exam", auth, authorizeRoles("student"), (req, res) => {
    res.json({
      practiceOnly: true,
      title: "RemoteExam Practice Environment",
      durationMinutes: 10,
      questions: [
        { id: "prac_1", questionText: "Sample Question 1: Which protocol secures web traffic?", options: ["HTTP", "HTTPS", "FTP", "SMTP"] },
        { id: "prac_2", questionText: "Sample Question 2: True or False — Practice exams do not affect official grades.", options: ["True", "False"] },
        { id: "prac_3", questionText: "Sample Question 3: What should you do if your connection drops?", options: ["Keep answering; autosave queues locally", "Close the app immediately"] },
      ],
    })
  })

  // =========================================================
  // EXPLAINABLE AI & EXAMINATION INTEGRITY INTELLIGENCE
  // =========================================================
  router.get("/v3/faculty/attempts/:attemptId/integrity-report", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const attempt = db.prepare("SELECT * FROM exam_attempts WHERE id = ?").get(req.params.attemptId)
    if (!attempt) return res.status(404).json({ message: "Attempt not found." })
    const events = db
      .prepare("SELECT * FROM proctoring_events WHERE attempt_id = ? ORDER BY created_at ASC")
      .all(attempt.id)
    const groupedIncidents = groupConsecutiveEvents(events)
    const review = db.prepare("SELECT * FROM proctoring_reviews WHERE attempt_id = ?").get(attempt.id)
    res.json({
      attemptId: attempt.id,
      examId: attempt.exam_id,
      studentId: attempt.student_id,
      rawEventCount: events.length,
      groupedIncidents,
      review: review || { status: "not_reviewed", notes: "" },
    })
  })

  router.post("/v3/student/attempts/:attemptId/appeal", auth, authorizeRoles("student"), (req, res) => {
    const attempt = db
      .prepare("SELECT id FROM exam_attempts WHERE id = ? AND student_id = ?")
      .get(req.params.attemptId, req.user.id)
    if (!attempt) return res.status(404).json({ message: "Attempt not found." })
    const explanation = String(req.body?.explanation || "").trim()
    if (!explanation) return res.status(400).json({ message: "Explanation is required." })
    const id = `app_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      "INSERT INTO integrity_appeals (id, attempt_id, student_id, explanation, status, created_at) VALUES (?, ?, ?, ?, 'Pending', ?)"
    ).run(id, attempt.id, req.user.id, explanation, now)
    res.status(201).json({ id, status: "Pending", createdAt: now })
  })

  router.get("/v3/admin/integrity/false-positives", auth, authorizeRoles("admin", "faculty"), (req, res) => {
    const reviews = db.prepare("SELECT status FROM proctoring_reviews").all()
    const totalReviewed = reviews.length
    const noActionOrFalsePositive = reviews.filter((r) => r.status === "no_action").length
    const furtherReview = reviews.filter((r) => r.status === "further_review").length
    const resolved = reviews.filter((r) => r.status === "resolved").length
    const rate = totalReviewed > 0 ? Math.round((noActionOrFalsePositive / totalReviewed) * 10000) / 100 : 0
    res.json({
      totalReviewed,
      noActionOrFalsePositive,
      furtherReview,
      resolved,
      falsePositiveRateAmongReviewed: rate,
    })
  })

  router.get("/v3/version", (req, res) => {
    res.json({ app: "RemoteExam", version: "3.0.0", minClientVersion: "2.0.0", status: "ok" })
  })

  router.get("/v3/system/maintenance", auth, (req, res) => {
    const row = db.prepare("SELECT value FROM system_settings WHERE key = 'maintenance_mode'").get()
    res.json({ maintenanceMode: row?.value === "true" })
  })

  router.post("/v3/system/maintenance", auth, authorizeRoles("admin"), (req, res) => {
    const enabled = Boolean(req.body?.enabled)
    const activeCount = db.prepare("SELECT COUNT(*) AS c FROM exam_attempts WHERE status = 'in_progress'").get().c
    const now = new Date().toISOString()
    db.prepare(
      "INSERT INTO system_settings (key, value, updated_at) VALUES ('maintenance_mode', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    ).run(enabled ? "true" : "false", now)
    appendChainedAudit(db, {
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "SET_MAINTENANCE_MODE",
      targetType: "system",
      details: { enabled, activeAttempts: activeCount },
    })
    res.json({ maintenanceMode: enabled, activeAttemptsWarning: activeCount > 0 ? activeCount : 0 })
  })

  router.get("/v3/system/backups", auth, authorizeRoles("admin"), (req, res) => {
    const backupDir = path.join(path.dirname(getDatabasePath()), "backups")
    if (!fs.existsSync(backupDir)) return res.json({ backups: [] })
    const files = fs.readdirSync(backupDir).map((f) => ({
      fileName: f,
      sizeBytes: fs.statSync(path.join(backupDir, f)).size,
    }))
    res.json({ backups: files })
  })

  // STUDENT FEEDBACK (Phase 7.3)
  db.exec(`
    CREATE TABLE IF NOT EXISTS student_feedback (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      exam_id TEXT,
      attempt_id TEXT,
      rating INTEGER,
      experience TEXT,
      usability TEXT,
      technical_issues TEXT,
      comments TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS student_preferences (
      student_id TEXT PRIMARY KEY,
      appearance TEXT DEFAULT 'system',
      text_size TEXT DEFAULT 'medium',
      reduced_motion INTEGER DEFAULT 0,
      notifications_enabled INTEGER DEFAULT 1,
      show_timeline INTEGER DEFAULT 1,
      show_reminders INTEGER DEFAULT 1,
      updated_at TEXT NOT NULL
    );
  `)

  router.post("/v3/student/feedback", auth, authorizeRoles("student"), (req, res) => {
    const { examId, attemptId, rating, experience, usability, technicalIssues, comments } = req.body || {}
    const id = `fb_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO student_feedback (id, student_id, exam_id, attempt_id, rating, experience, usability, technical_issues, comments, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.user.id, examId || null, attemptId || null, Number(rating) || 5, experience || "", usability || "", technicalIssues || "", comments || "", now)
    res.status(201).json({ id, createdAt: now })
  })

  router.get("/v3/admin/feedback", auth, authorizeRoles("admin", "faculty"), (req, res) => {
    const rows = db.prepare(
      `SELECT f.*, u.name AS student_name, e.title AS exam_title
       FROM student_feedback f
       LEFT JOIN users u ON f.student_id = u.id
       LEFT JOIN exams e ON f.exam_id = e.id
       ORDER BY f.created_at DESC LIMIT 100`
    ).all()
    res.json({ feedback: rows })
  })

  router.get("/v3/student/preferences", auth, authorizeRoles("student"), (req, res) => {
    const row = db.prepare("SELECT * FROM student_preferences WHERE student_id = ?").get(req.user.id)
    if (!row) {
      return res.json({
        appearance: "system",
        textSize: "medium",
        reducedMotion: false,
        notificationsEnabled: true,
        showTimeline: true,
        showReminders: true,
      })
    }
    res.json({
      appearance: row.appearance || "system",
      textSize: row.text_size || "medium",
      reducedMotion: Boolean(row.reduced_motion),
      notificationsEnabled: Boolean(row.notifications_enabled),
      showTimeline: Boolean(row.show_timeline),
      showReminders: Boolean(row.show_reminders),
    })
  })

  router.put("/v3/student/preferences", auth, authorizeRoles("student"), (req, res) => {
    const { appearance, textSize, reducedMotion, notificationsEnabled, showTimeline, showReminders } = req.body || {}
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO student_preferences (student_id, appearance, text_size, reduced_motion, notifications_enabled, show_timeline, show_reminders, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id) DO UPDATE SET
         appearance = excluded.appearance,
         text_size = excluded.text_size,
         reduced_motion = excluded.reduced_motion,
         notifications_enabled = excluded.notifications_enabled,
         show_timeline = excluded.show_timeline,
         show_reminders = excluded.show_reminders,
         updated_at = excluded.updated_at`
    ).run(
      req.user.id,
      appearance || "system",
      textSize || "medium",
      reducedMotion ? 1 : 0,
      notificationsEnabled !== false ? 1 : 0,
      showTimeline !== false ? 1 : 0,
      showReminders !== false ? 1 : 0,
      now
    )
    res.json({ saved: true, updatedAt: now })
  })

  // SMART ACADEMIC CALENDAR & PLANNER (Phase 7.4)
  db.exec(`
    CREATE TABLE IF NOT EXISTS academic_calendar_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      description TEXT,
      department TEXT,
      semester TEXT,
      section TEXT,
      created_by TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      is_institutional INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `)

  function getAuthorizedCalendarEvents(user) {
    const events = []
    // 1. Synchronize scheduled examinations from exams table
    let examRows = []
    if (user.role === "admin") {
      examRows = db.prepare(
        `SELECT e.*, s.name AS subject_name FROM exams e LEFT JOIN subjects s ON e.subject_id = s.id WHERE e.status != 'Archived'`
      ).all()
    } else if (user.role === "faculty") {
      examRows = db.prepare(
        `SELECT e.*, s.name AS subject_name FROM exams e LEFT JOIN subjects s ON e.subject_id = s.id WHERE e.created_by = ? AND e.status != 'Archived'`
      ).all(user.id)
    } else {
      examRows = db.prepare(
        `SELECT DISTINCT e.*, s.name AS subject_name
         FROM exams e
         LEFT JOIN subjects s ON e.subject_id = s.id
         LEFT JOIN exam_assignments ea ON ea.exam_id = e.id AND ea.student_id = ?
         WHERE e.status IN ('Published', 'Scheduled', 'Active', 'Available')
           AND (ea.student_id IS NOT NULL OR e.department_id = ?)`
      ).all(user.id, user.department || "")
    }

    for (const ex of examRows) {
      if (!ex.start_time) continue
      events.push({
        id: `exam_${ex.id}`,
        examId: ex.id,
        title: ex.title,
        subjectName: ex.subject_name || "",
        eventType: "exam",
        startTime: ex.start_time,
        endTime: ex.end_time || ex.start_time,
        durationMinutes: ex.duration_minutes,
        status: ex.status,
        department: ex.department_id || "",
        isInstitutional: true,
        readOnly: true,
      })
    }

    // 2. Institutional & personal calendar events
    const customRows = db.prepare("SELECT * FROM academic_calendar_events ORDER BY start_time ASC").all()
    for (const ev of customRows) {
      if (ev.is_institutional) {
        events.push({
          id: ev.id,
          title: ev.title,
          eventType: ev.event_type,
          startTime: ev.start_time,
          endTime: ev.end_time,
          description: ev.description || "",
          department: ev.department || "",
          semester: ev.semester || "",
          section: ev.section || "",
          isInstitutional: true,
          readOnly: user.role === "student",
        })
      } else if (ev.created_by === user.id) {
        events.push({
          id: ev.id,
          title: ev.title,
          eventType: ev.event_type,
          startTime: ev.start_time,
          endTime: ev.end_time,
          description: ev.description || "",
          isInstitutional: false,
          readOnly: false,
        })
      }
    }
    return events
  }

  router.get("/v3/calendar/events", auth, (req, res) => {
    res.json({ events: getAuthorizedCalendarEvents(req.user) })
  })

  router.post("/v3/calendar/events", auth, (req, res) => {
    const { title, eventType, startTime, endTime, description, department, semester, section } = req.body || {}
    if (!title || !startTime) return res.status(400).json({ message: "Title and startTime are required." })
    const isInstitutional = req.user.role === "admin" || req.user.role === "faculty" ? 1 : 0
    const finalType = isInstitutional ? (eventType || "academic") : "study_reminder"
    const id = `cal_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO academic_calendar_events (id, title, event_type, start_time, end_time, description, department, semester, section, created_by, created_by_role, is_institutional, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, title, finalType, startTime, endTime || startTime, description || "", department || "", semester || "", section || "", req.user.id, req.user.role, isInstitutional, now)
    res.status(201).json({ id, title, eventType: finalType, startTime, endTime: endTime || startTime, isInstitutional: Boolean(isInstitutional) })
  })

  router.delete("/v3/calendar/events/:id", auth, (req, res) => {
    const existing = db.prepare("SELECT * FROM academic_calendar_events WHERE id = ?").get(req.params.id)
    if (!existing) return res.status(404).json({ message: "Event not found." })
    if (req.user.role === "student" && (existing.is_institutional || existing.created_by !== req.user.id)) {
      return res.status(403).json({ message: "Students can only delete their own personal study reminders." })
    }
    db.prepare("DELETE FROM academic_calendar_events WHERE id = ?").run(req.params.id)
    res.json({ deleted: true })
  })

  router.post("/v3/calendar/conflicts", auth, authorizeRoles("admin", "faculty"), (req, res) => {
    const { examId, startTime, endTime, department, semester, section } = req.body || {}
    const conflicts = []
    if (!startTime || !endTime || new Date(startTime) >= new Date(endTime)) {
      conflicts.push({ type: "INVALID_RANGE", severity: "blocking", message: "Start time must be earlier than end time." })
    } else {
      const sMs = new Date(startTime).getTime()
      const eMs = new Date(endTime).getTime()
      const holidays = db.prepare("SELECT * FROM academic_calendar_events WHERE event_type = 'holiday'").all()
      for (const h of holidays) {
        if (new Date(h.start_time).getTime() <= eMs && new Date(h.end_time).getTime() >= sMs) {
          conflicts.push({ type: "HOLIDAY_CONFLICT", severity: "warning", message: `Overlaps with institutional holiday: ${h.title}` })
        }
      }
      const exams = db.prepare("SELECT * FROM exams WHERE status != 'Archived' AND id != ?").all(examId || "")
      for (const ex of exams) {
        if (!ex.start_time || !ex.end_time) continue
        if (new Date(ex.start_time).getTime() < eMs && new Date(ex.end_time).getTime() > sMs) {
          if (department && ex.department_id === department) {
            conflicts.push({ type: "CLASS_OVERLAP", severity: "blocking", message: `Overlaps with "${ex.title}" for ${department}` })
          }
        }
      }
    }
    res.json({ conflicts, hasBlocking: conflicts.some((c) => c.severity === "blocking") })
  })

  router.get("/v3/calendar/export.ics", auth, (req, res) => {
    const events = getAuthorizedCalendarEvents(req.user)
    const fmt = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z"
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//RemoteExam//Academic Calendar 3.5//EN",
    ]
    for (const ev of events) {
      lines.push("BEGIN:VEVENT")
      lines.push(`UID:${ev.id}@remoteexam.local`)
      lines.push(`DTSTAMP:${fmt(new Date().toISOString())}`)
      lines.push(`DTSTART:${fmt(ev.startTime)}`)
      lines.push(`DTEND:${fmt(ev.endTime || ev.startTime)}`)
      lines.push(`SUMMARY:${String(ev.title || "").replace(/[\r\n]/g, " ")}`)
      lines.push(`CATEGORIES:${String(ev.eventType || "ACADEMIC").toUpperCase()}`)
      lines.push("END:VEVENT")
    }
    lines.push("END:VCALENDAR")
    res.setHeader("Content-Type", "text/calendar; charset=utf-8")
    res.setHeader("Content-Disposition", 'attachment; filename="remoteexam-calendar.ics"')
    res.send(lines.join("\r\n"))
  })

  // CENTRALIZED APPROVAL CENTRE (Phase 7.5)
  router.get("/v3/admin/approvals", auth, authorizeRoles("admin"), (req, res) => {
    const items = []

    // 1. Unpublished / Pending Results
    try {
      const pendingResults = db.prepare(
        `SELECT r.id, r.attempt_id, r.exam_id, r.student_id, r.score, r.total_marks, r.percentage, r.grade, r.status, r.submitted_at, r.published,
                e.title AS exam_title, u.name AS student_name
         FROM results r
         LEFT JOIN exams e ON r.exam_id = e.id
         LEFT JOIN users u ON r.student_id = u.id
         WHERE r.deleted_at IS NULL AND (r.published IS NULL OR r.published = 0)
         ORDER BY r.submitted_at DESC LIMIT 50`
      ).all()
      for (const r of pendingResults) {
        items.push({
          id: `res_${r.id}`,
          refId: r.id,
          examId: r.exam_id,
          category: "results",
          title: `Result Publication: ${r.exam_title || r.exam_id}`,
          studentId: r.student_id,
          studentName: r.student_name || r.student_id,
          status: "Pending Review",
          submittedAt: r.submitted_at,
          details: r,
        })
      }
    } catch { /* ignore if table schema differs */ }

    // 2. Profile Correction Requests
    try {
      const corrections = db.prepare(
        `SELECT pcr.*, u.name AS student_name
         FROM profile_correction_requests pcr
         LEFT JOIN users u ON pcr.student_id = u.id
         ORDER BY pcr.created_at DESC LIMIT 50`
      ).all()
      for (const c of corrections) {
        items.push({
          id: `pcr_${c.id}`,
          refId: c.id,
          category: "profile",
          title: `Profile Correction: ${c.field_name || "Details"}`,
          studentId: c.student_id,
          studentName: c.student_name || c.student_id,
          status: c.status || "Pending",
          submittedAt: c.created_at,
          details: c,
        })
      }
    } catch { /* ignore */ }

    // 3. Integrity Appeals
    try {
      const appeals = db.prepare(
        `SELECT ia.*, u.name AS student_name
         FROM integrity_appeals ia
         LEFT JOIN users u ON ia.student_id = u.id
         ORDER BY ia.created_at DESC LIMIT 50`
      ).all()
      for (const a of appeals) {
        items.push({
          id: `app_${a.id}`,
          refId: a.id,
          category: "appeals",
          title: `Integrity Appeal (${a.attempt_id || a.id})`,
          studentId: a.student_id,
          studentName: a.student_name || a.student_id,
          status: a.status || "Pending",
          submittedAt: a.created_at,
          details: a,
        })
      }
    } catch { /* ignore */ }

    // 4. Examination Recovery Events
    try {
      const recoveries = db.prepare(
        `SELECT re.*, u.name AS student_name
         FROM recovery_events re
         LEFT JOIN users u ON re.student_id = u.id
         ORDER BY re.created_at DESC LIMIT 50`
      ).all()
      for (const rec of recoveries) {
        items.push({
          id: `rec_${rec.id}`,
          refId: rec.id,
          category: "recovery",
          title: `Recovery Event: ${rec.event_type || "Sync"}`,
          studentId: rec.student_id,
          studentName: rec.student_name || rec.student_id,
          status: rec.status || "Logged",
          submittedAt: rec.created_at,
          details: rec,
        })
      }
    } catch { /* ignore */ }

    // 5. Support / Other Requests
    try {
      const tickets = db.prepare(
        `SELECT t.*, u.name AS student_name
         FROM support_tickets t
         LEFT JOIN users u ON t.student_id = u.id
         ORDER BY t.updated_at DESC LIMIT 50`
      ).all()
      for (const t of tickets) {
        items.push({
          id: `tkt_${t.id}`,
          refId: t.id,
          category: "other",
          title: `Support: ${t.subject}`,
          studentId: t.student_id,
          studentName: t.student_name || t.student_id,
          status: t.status || "Open",
          submittedAt: t.updated_at || t.created_at,
          details: t,
        })
      }
    } catch { /* ignore */ }

    res.json({ items })
  })

  // ACADEMIC INTELLIGENCE ENGINE (Phase 7.6)
  router.get("/v3/admin/academic-intelligence", auth, authorizeRoles("admin", "faculty"), (req, res) => {
    const { department, semester, section, subjectId, examId, studentId, supportThreshold } = req.query || {}
    const threshold = Number(supportThreshold) > 0 ? Number(supportThreshold) : 50

    const params = []
    let where = "WHERE r.deleted_at IS NULL"
    if (req.user.role === "faculty") {
      where += " AND e.created_by = ?"
      params.push(req.user.id)
    }
    if (department) { where += " AND u.department_id = ?"; params.push(department) }
    if (semester) { where += " AND u.semester = ?"; params.push(semester) }
    if (section) { where += " AND u.section = ?"; params.push(section) }
    if (subjectId) { where += " AND e.subject_id = ?"; params.push(subjectId) }
    if (examId) { where += " AND r.exam_id = ?"; params.push(examId) }
    if (studentId) { where += " AND r.student_id = ?"; params.push(studentId) }

    const rawRows = db.prepare(
      `SELECT r.attempt_id, r.exam_id, r.student_id, r.submitted_at,
              e.title AS exam_title, e.subject_id, s.name AS subject_name,
              u.name AS student_name, u.department_id AS department, u.semester, u.section,
              r.percentage, r.status AS result_status, r.grade, r.score, r.total_marks AS max_score
       FROM results r
       LEFT JOIN exams e ON r.exam_id = e.id
       LEFT JOIN subjects s ON e.subject_id = s.id
       LEFT JOIN users u ON r.student_id = u.id
       ${where}
       ORDER BY r.submitted_at DESC`
    ).all(...params)

    const rows = rawRows.map((r) => ({
      ...r,
      passed: String(r.result_status || "").toLowerCase() === "pass" || String(r.result_status || "").toLowerCase() === "passed",
    }))

    const validRows = rows.filter((r) => typeof r.percentage === "number")
    const studentSet = new Set(validRows.map((r) => r.student_id))
    const totalStudentsAssessed = studentSet.size
    const totalCompletedAssessments = validRows.length
    const averagePercentage = totalCompletedAssessments > 0
      ? Math.round(validRows.reduce((sum, r) => sum + r.percentage, 0) / totalCompletedAssessments)
      : 0
    const highestPercentage = totalCompletedAssessments > 0 ? Math.max(...validRows.map((r) => r.percentage)) : 0
    const lowestPercentage = totalCompletedAssessments > 0 ? Math.min(...validRows.map((r) => r.percentage)) : 0
    const passedCount = validRows.filter((r) => r.passed).length
    const passPercentage = totalCompletedAssessments > 0 ? Math.round((passedCount / totalCompletedAssessments) * 100) : 0

    // Grade distribution
    const gradeDistribution = {}
    for (const r of validRows) {
      const g = r.grade || (r.passed ? "P" : "F")
      gradeDistribution[g] = (gradeDistribution[g] || 0) + 1
    }

    // Subject-wise performance
    const subjMap = {}
    for (const r of validRows) {
      const key = r.subject_name || r.subject_id || "General"
      if (!subjMap[key]) subjMap[key] = { subject: key, count: 0, totalPct: 0, passed: 0 }
      subjMap[key].count += 1
      subjMap[key].totalPct += r.percentage
      if (r.passed) subjMap[key].passed += 1
    }
    const subjectPerformance = Object.values(subjMap).map((s) => ({
      subject: s.subject,
      assessments: s.count,
      averagePercentage: Math.round(s.totalPct / s.count),
      passPercentage: Math.round((s.passed / s.count) * 100),
    }))

    // Class comparison (Department + Semester)
    const classMap = {}
    for (const r of validRows) {
      const key = `${r.department || "Unassigned"}${r.semester ? ` Sem ${r.semester}` : ""}`
      if (!classMap[key]) classMap[key] = { className: key, count: 0, totalPct: 0 }
      classMap[key].count += 1
      classMap[key].totalPct += r.percentage
    }
    const classComparison = Object.values(classMap).map((c) => ({
      className: c.className,
      sampleSize: c.count,
      averagePercentage: Math.round(c.totalPct / c.count),
    }))

    // Advisory Academic Support Identification
    const stuMap = {}
    for (const r of validRows) {
      if (!stuMap[r.student_id]) stuMap[r.student_id] = { studentId: r.student_id, studentName: r.student_name || r.student_id, count: 0, totalPct: 0, fails: 0 }
      stuMap[r.student_id].count += 1
      stuMap[r.student_id].totalPct += r.percentage
      if (!r.passed) stuMap[r.student_id].fails += 1
    }
    const studentPerformance = Object.values(stuMap).map((st) => ({
      studentId: st.studentId,
      studentName: st.studentName,
      assessments: st.count,
      averagePercentage: Math.round(st.totalPct / st.count),
      failedCount: st.fails,
    }))
    const supportCandidates = studentPerformance
      .filter((st) => st.averagePercentage < threshold || st.failedCount >= 2)
      .map((st) => ({
        ...st,
        reason: st.averagePercentage < threshold
          ? `Average (${st.averagePercentage}%) is below advisory threshold (${threshold}%)`
          : `${st.failedCount} failed assessments recorded`,
      }))

    // Transparent Statistical Observations
    const observations = []
    if (totalCompletedAssessments > 0) {
      observations.push(`Overall pass rate is ${passPercentage}% across ${totalCompletedAssessments} completed assessments (${totalStudentsAssessed} students).`)
      if (subjectPerformance.length > 0) {
        const sortedSubj = [...subjectPerformance].sort((a, b) => a.averagePercentage - b.averagePercentage)
        observations.push(`Lowest average subject: ${sortedSubj[0].subject} (${sortedSubj[0].averagePercentage}% across ${sortedSubj[0].assessments} assessments).`)
      }
      if (supportCandidates.length > 0) {
        observations.push(`${supportCandidates.length} student(s) may benefit from additional academic revision (advisory threshold: ${threshold}%).`)
      }
    }

    res.json({
      summary: {
        totalStudentsAssessed,
        totalCompletedAssessments,
        averagePercentage,
        highestPercentage,
        lowestPercentage,
        passPercentage,
        supportThreshold: threshold,
      },
      gradeDistribution,
      subjectPerformance,
      classComparison,
      studentPerformance,
      supportCandidates,
      observations,
    })
  })

  // DIGITAL STUDENT IDENTITY & DOCUMENT WALLET (Phase 7.7)
  db.exec(`
    CREATE TABLE IF NOT EXISTS academic_documents (
      id TEXT PRIMARY KEY,
      doc_number TEXT UNIQUE NOT NULL,
      doc_type TEXT NOT NULL,
      student_id TEXT NOT NULL,
      exam_id TEXT,
      title TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      version INTEGER DEFAULT 1,
      status TEXT DEFAULT 'Active',
      issued_by TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      revoked_reason TEXT
    );
  `)

  try { db.exec("ALTER TABLE academic_documents ADD COLUMN verification_token TEXT") } catch { /* exists */ }
  try { db.exec("ALTER TABLE academic_documents ADD COLUMN integrity_hash TEXT") } catch { /* exists */ }

  router.get("/v3/verify/:token", (req, res) => {
    const token = String(req.params.token || "").trim()
    if (!token || token.length < 16) {
      return res.status(404).json({ valid: false, status: "Not Found", message: "Document not found." })
    }
    const doc = db.prepare(
      `SELECT d.doc_number, d.doc_type, d.title, d.version, d.status, d.issued_at, d.integrity_hash, d.revoked_reason, u.name AS student_name
       FROM academic_documents d
       LEFT JOIN users u ON d.student_id = u.id
       WHERE d.verification_token = ?`
    ).get(token)

    if (!doc) {
      return res.status(404).json({ valid: false, status: "Not Found", message: "Document not found." })
    }

    const maskedName = doc.student_name
      ? `${doc.student_name[0]}${"*".repeat(Math.max(2, doc.student_name.length - 2))}${doc.student_name.slice(-1)}`
      : "Student"

    res.json({
      valid: doc.status === "Active",
      status: doc.status,
      docNumber: doc.doc_number,
      docType: doc.doc_type,
      title: doc.title,
      version: doc.version,
      issuedAt: doc.issued_at,
      integrityHash: doc.integrity_hash,
      revokedReason: doc.status === "Revoked" ? doc.revoked_reason : undefined,
      maskedStudent: maskedName,
    })
  })

  router.get("/v3/documents", auth, (req, res) => {
    if (req.user.role === "admin") {
      const docs = db.prepare(
        `SELECT d.*, u.name AS student_name, e.title AS exam_title
         FROM academic_documents d
         LEFT JOIN users u ON d.student_id = u.id
         LEFT JOIN exams e ON d.exam_id = e.id
         ORDER BY d.issued_at DESC LIMIT 200`
      ).all()
      return res.json({ documents: docs })
    }

    if (req.user.role !== "student") {
      return res.status(403).json({ message: "Access denied." })
    }

    const docs = db.prepare(
      `SELECT d.*, u.name AS student_name, e.title AS exam_title
       FROM academic_documents d
       LEFT JOIN users u ON d.student_id = u.id
       LEFT JOIN exams e ON d.exam_id = e.id
       WHERE d.student_id = ?
       ORDER BY d.issued_at DESC`
    ).all(req.user.id)

    // Include student's own verified digital identity preview if not yet formally issued
    const hasIdentity = docs.some((d) => d.doc_type === "identity" && d.status === "Active")
    const student = db.prepare("SELECT id, name, email, department, semester, section, status FROM users WHERE id = ?").get(req.user.id)
    if (!hasIdentity && student) {
      docs.unshift({
        id: `idcard_${student.id}`,
        doc_number: `ID-${student.id}`,
        doc_type: "identity",
        student_id: student.id,
        student_name: student.name,
        title: "Digital Student Identity Card",
        snapshot_json: JSON.stringify(student),
        version: 1,
        status: "Active",
        issued_at: new Date().toISOString(),
        isDynamic: true,
      })
    }

    // Include officially published scorecards
    const published = db.prepare(
      `SELECT a.id AS attempt_id, a.exam_id, a.submitted_at, e.title AS exam_title, r.score, r.max_score, r.percentage, r.grade, r.passed
       FROM attempts a
       LEFT JOIN exams e ON a.exam_id = e.id
       LEFT JOIN results r ON r.attempt_id = a.id
       WHERE a.student_id = ? AND a.published = 1
       ORDER BY a.submitted_at DESC`
    ).all(req.user.id)

    for (const p of published) {
      docs.push({
        id: `sc_${p.attempt_id}`,
        doc_number: `SC-${p.attempt_id.slice(0, 8).toUpperCase()}`,
        doc_type: "scorecard",
        student_id: req.user.id,
        student_name: student?.name || req.user.name,
        exam_id: p.exam_id,
        exam_title: p.exam_title,
        title: `Statement of Marks: ${p.exam_title}`,
        snapshot_json: JSON.stringify(p),
        version: 1,
        status: "Active",
        issued_at: p.submitted_at || new Date().toISOString(),
        isDynamic: true,
      })
    }

    res.json({ documents: docs })
  })

  router.post("/v3/admin/documents/issue", auth, authorizeRoles("admin"), (req, res) => {
    const { docType, studentId, examId, title, department } = req.body || {}
    if (!docType || !title) return res.status(400).json({ message: "docType and title are required." })

    let targetStudents = []
    if (studentId) {
      const st = db.prepare("SELECT id, name, email, department, semester, section, status FROM users WHERE id = ? AND role = 'student'").get(studentId)
      if (!st) return res.status(404).json({ message: "Student not found." })
      targetStudents = [st]
    } else if (department) {
      targetStudents = db.prepare("SELECT id, name, email, department, semester, section, status FROM users WHERE department = ? AND role = 'student'").all(department)
    } else {
      return res.status(400).json({ message: "Provide studentId or department for issuance." })
    }

    const exam = examId ? db.prepare("SELECT id, title, start_time, end_time, duration_minutes FROM exams WHERE id = ?").get(examId) : null
    const now = new Date().toISOString()
    const issued = []

    for (const st of targetStudents) {
      const prev = db.prepare(
        "SELECT id, version FROM academic_documents WHERE student_id = ? AND doc_type = ? AND COALESCE(exam_id, '') = COALESCE(?, '') AND status = 'Active'"
      ).get(st.id, docType, examId || null)

      let nextVersion = 1
      if (prev) {
        nextVersion = (prev.version || 1) + 1
        db.prepare("UPDATE academic_documents SET status = 'Superseded' WHERE id = ?").run(prev.id)
      }

      const id = `doc_${crypto.randomUUID().slice(0, 8)}`
      const docNumber = `RE-${docType.slice(0, 3).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
      const verificationToken = crypto.randomBytes(18).toString("hex")
      const snapshot = { student: st, exam, issuedAt: now }
      const canonical = JSON.stringify({ docNumber, docType, studentId: st.id, examId: examId || null, title, version: nextVersion, issuedAt: now })
      const integrityHash = crypto.createHash("sha256").update(canonical).digest("hex")
      db.prepare(
        `INSERT INTO academic_documents (id, doc_number, doc_type, student_id, exam_id, title, snapshot_json, version, status, issued_by, issued_at, verification_token, integrity_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?)`
      ).run(id, docNumber, docType, st.id, examId || null, title, JSON.stringify(snapshot), nextVersion, req.user.id, now, verificationToken, integrityHash)
      issued.push({ id, docNumber, studentId: st.id, version: nextVersion, verificationToken, integrityHash })
    }

    res.status(201).json({ issuedCount: issued.length, issued })
  })

  router.patch("/v3/admin/documents/:id/revoke", auth, authorizeRoles("admin"), (req, res) => {
    const { reason } = req.body || {}
    if (!reason || !String(reason).trim()) return res.status(400).json({ message: "Revocation reason is required." })
    const existing = db.prepare("SELECT * FROM academic_documents WHERE id = ?").get(req.params.id)
    if (!existing) return res.status(404).json({ message: "Document not found." })
    db.prepare("UPDATE academic_documents SET status = 'Revoked', revoked_reason = ? WHERE id = ?").run(String(reason).trim(), req.params.id)
    res.json({ revoked: true, id: req.params.id })
  })

  return router
}

module.exports = { createV3Router }
