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

  return router
}

module.exports = { createV3Router }
