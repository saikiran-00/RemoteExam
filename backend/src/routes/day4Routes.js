const express = require("express")
const crypto = require("crypto")
const { authenticate, authorizeRoles } = require("../middleware/auth")

const CHALLENGE_POOL = ["BLINK", "TURN_LEFT", "TURN_RIGHT", "LOOK_UP", "LOOK_DOWN"]

function pickRandomChallenges(count = 3) {
  const pool = [...CHALLENGE_POOL]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, Math.min(count, pool.length))
}

function createDay4Router(db) {
  const router = express.Router()
  const auth = authenticate(db)

  // Recent event deduplication map: `${attemptId}:${eventType}` -> timestampMs
  const recentEventMap = new Map()
  const DEDUP_WINDOW_MS = 3000

  // =========================================================
  // PRE-EXAMINATION DEVICE READINESS SESSION
  // =========================================================
  router.post("/v2/readiness/verify", auth, authorizeRoles("student"), (req, res) => {
    const examId = String(req.body?.examId || "").trim()
    const cameraOk = Boolean(req.body?.cameraOk)
    const networkOk = Boolean(req.body?.networkOk)
    if (!examId) {
      return res.status(400).json({ message: "examId is required." })
    }
    if (!cameraOk || !networkOk) {
      return res.status(400).json({
        verified: false,
        message: "Camera and backend connectivity checks must pass.",
      })
    }
    const readinessToken = `rdy_${crypto.randomUUID().slice(0, 12)}`
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString()
    res.json({
      verified: true,
      readinessToken,
      examId,
      expiresAt,
    })
  })

  // =========================================================
  // RANDOMIZED ACTIVE LIVENESS CHALLENGES
  // =========================================================
  router.post("/v2/liveness/challenge", auth, authorizeRoles("student"), (req, res) => {
    const examId = String(req.body?.examId || "").trim()
    const count = Math.min(5, Math.max(2, Number(req.body?.count) || 3))
    if (!examId) {
      return res.status(400).json({ message: "examId is required." })
    }

    const exam = db.prepare("SELECT id FROM exams WHERE id = ?").get(examId)
    if (!exam) {
      return res.status(404).json({ message: "Examination not found." })
    }

    const id = `liv_${crypto.randomUUID().slice(0, 8)}`
    const nowMs = Date.now()
    const expiresAt = new Date(nowMs + 2 * 60 * 1000).toISOString()
    const challenges = pickRandomChallenges(count)

    db.prepare(
      `INSERT INTO liveness_challenges (id, exam_id, student_id, challenges_json, status, expires_at, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?)`
    ).run(id, examId, req.user.id, JSON.stringify(challenges), expiresAt, new Date(nowMs).toISOString())

    res.status(201).json({
      challengeId: id,
      examId,
      challenges,
      expiresAt,
    })
  })

  router.post(
    "/v2/liveness/challenge/:challengeId/verify",
    auth,
    authorizeRoles("student"),
    (req, res) => {
      const challengeId = String(req.params.challengeId || "").trim()
      const row = db
        .prepare("SELECT * FROM liveness_challenges WHERE id = ? AND student_id = ?")
        .get(challengeId, req.user.id)

      if (!row) {
        return res.status(404).json({ message: "Liveness challenge not found." })
      }
      if (row.status === "completed") {
        return res.status(409).json({ message: "Liveness challenge already completed (replay blocked)." })
      }
      if (Date.now() > new Date(row.expires_at).getTime()) {
        db.prepare("UPDATE liveness_challenges SET status = 'expired' WHERE id = ?").run(challengeId)
        return res.status(403).json({ message: "Liveness challenge expired." })
      }

      const expected = JSON.parse(row.challenges_json || "[]")
      const completedSteps = Array.isArray(req.body?.completedSteps)
        ? req.body.completedSteps.map(String)
        : []

      const orderMatches =
        completedSteps.length === expected.length &&
        expected.every((step, idx) => completedSteps[idx] === step)

      if (!orderMatches) {
        db.prepare("UPDATE liveness_challenges SET status = 'failed' WHERE id = ?").run(challengeId)
        return res.status(400).json({
          verified: false,
          message: "Liveness challenge sequence did not match.",
        })
      }

      const now = new Date().toISOString()
      db.prepare(
        "UPDATE liveness_challenges SET status = 'completed', completed_at = ? WHERE id = ?"
      ).run(now, challengeId)

      res.json({
        verified: true,
        challengeId,
        completedAt: now,
      })
    }
  )

  // =========================================================
  // CENTRALIZED PROCTORING EVENT PIPELINE
  // =========================================================
  router.post("/v2/proctoring/events", auth, authorizeRoles("student"), (req, res) => {
    const examId = String(req.body?.examId || "").trim()
    const attemptId = String(req.body?.attemptId || "").trim()
    const eventType = String(req.body?.eventType || "").trim().toUpperCase()

    if (!examId || !attemptId || !eventType) {
      return res.status(400).json({ message: "examId, attemptId, and eventType are required." })
    }

    const attempt = db
      .prepare("SELECT id, status FROM exam_attempts WHERE id = ? AND exam_id = ? AND student_id = ?")
      .get(attemptId, examId, req.user.id)
    if (!attempt) {
      return res.status(404).json({ message: "Attempt not found." })
    }
    if (attempt.status !== "in_progress") {
      return res.status(409).json({ message: "Cannot log events for a finalized attempt." })
    }

    const dedupKey = `${attemptId}:${eventType}`
    const nowMs = Date.now()
    const lastMs = recentEventMap.get(dedupKey) || 0
    if (nowMs - lastMs < DEDUP_WINDOW_MS) {
      return res.json({ deduplicated: true, eventType })
    }
    recentEventMap.set(dedupKey, nowMs)

    const metadata = {
      durationMs: Number(req.body?.durationMs) || 0,
      confidence: req.body?.confidence !== undefined ? Number(req.body.confidence) : null,
      platform: String(req.body?.platform || "web"),
      source: String(req.body?.source || "client"),
      clientTimestamp: req.body?.clientTimestamp || null,
    }

    const id = `proc_${crypto.randomUUID().slice(0, 8)}`
    const serverTimestamp = new Date(nowMs).toISOString()
    db.prepare(
      `INSERT INTO proctoring_events (id, attempt_id, exam_id, student_id, event_type, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, attemptId, examId, req.user.id, eventType, JSON.stringify(metadata), serverTimestamp)

    res.status(201).json({
      recorded: true,
      id,
      eventType,
      serverTimestamp,
    })
  })

  // =========================================================
  // FACULTY PROCTORING REVIEW SUMMARY
  // =========================================================
  router.get(
    "/faculty/exams/:examId/proctoring",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const examId = String(req.params.examId || "").trim()
      const exam = db.prepare("SELECT id, created_by FROM exams WHERE id = ?").get(examId)
      if (!exam) {
        return res.status(404).json({ message: "Examination not found." })
      }
      if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
        return res.status(403).json({ message: "Access denied." })
      }

      const events = db
        .prepare(
          `SELECT pe.*, u.name AS student_name
           FROM proctoring_events pe
           INNER JOIN users u ON u.id = pe.student_id
           WHERE pe.exam_id = ?
           ORDER BY pe.created_at DESC`
        )
        .all(examId)

      const byStudent = new Map()
      for (const ev of events) {
        if (!byStudent.has(ev.student_id)) {
          byStudent.set(ev.student_id, {
            studentId: ev.student_id,
            studentName: ev.student_name,
            totalEvents: 0,
            lastEventAt: ev.created_at,
            reviewIndicator: "No reviewable events",
          })
        }
        const entry = byStudent.get(ev.student_id)
        entry.totalEvents += 1
        entry.reviewIndicator =
          entry.totalEvents >= 3 ? "Multiple sustained events" : "Review recommended"
      }

      res.json({
        examId,
        students: Array.from(byStudent.values()),
        recentEvents: events.slice(0, 50),
      })
    }
  )

  return router
}

module.exports = { createDay4Router }
