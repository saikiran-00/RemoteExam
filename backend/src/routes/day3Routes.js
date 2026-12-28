const express = require("express")
const crypto = require("crypto")
const { authenticate, authorizeRoles } = require("../middleware/auth")
const { computeGrade } = require("../utils/grading")

function shuffleArray(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function createDay3Router(db) {
  const router = express.Router()
  const auth = authenticate(db)

  // In-memory SSE clients: Map<userId, Set<{ res, role, examId }>>
  const sseClients = new Map()

  function emitRealtime(targetUserId, eventName, payload) {
    const clients = sseClients.get(targetUserId)
    if (!clients) return
    const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`
    for (const client of clients) {
      try {
        client.res.write(data)
      } catch {
        // Ignore closed stream
      }
    }
  }

  function emitToExamFaculty(examId, eventName, payload) {
    const exam = db.prepare("SELECT created_by FROM exams WHERE id = ?").get(examId)
    if (exam?.created_by) {
      emitRealtime(exam.created_by, eventName, payload)
    }
  }

  function finalizeAttempt(attempt, exam, reason = "submitted") {
    const now = new Date().toISOString()
    const questions = db
      .prepare("SELECT id, correct_answer, marks FROM questions WHERE exam_id = ?")
      .all(exam.id)
    const answers = db
      .prepare("SELECT question_id, selected_answer FROM student_answers WHERE attempt_id = ?")
      .all(attempt.id)
    const answerMap = new Map(answers.map((a) => [a.question_id, a.selected_answer]))

    let totalMarks = 0
    let obtainedMarks = 0
    let correctCount = 0
    let incorrectCount = 0
    let unansweredCount = 0
    let negativeMarks = 0
    const negPenalty = Number(exam.negative_marking) || 0

    for (const q of questions) {
      const qMarks = Number(q.marks) || 1
      totalMarks += qMarks
      const sel = answerMap.get(q.id)
      if (sel === undefined || sel === null || sel === "") {
        unansweredCount += 1
      } else if (String(sel) === String(q.correct_answer)) {
        correctCount += 1
        obtainedMarks += qMarks
      } else {
        incorrectCount += 1
        negativeMarks += negPenalty
        obtainedMarks -= negPenalty
      }
    }

    obtainedMarks = Math.max(0, Math.round(obtainedMarks * 100) / 100)
    const percentage =
      totalMarks > 0 ? Math.round((obtainedMarks / totalMarks) * 10000) / 100 : 0
    const passingThreshold = Number(exam.passing_marks) || 0
    const passed = passingThreshold === 0
      ? true
      : (passingThreshold > totalMarks && totalMarks > 0 ? percentage >= passingThreshold : obtainedMarks >= passingThreshold)

    db.exec("BEGIN TRANSACTION;")
    try {
      db.prepare(
        "UPDATE exam_attempts SET status = ?, submitted_at = ? WHERE id = ?"
      ).run(reason === "terminated" ? "terminated" : "submitted", now, attempt.id)

      const existingResult = db
        .prepare("SELECT * FROM results WHERE attempt_id = ?")
        .get(attempt.id)

      if (!existingResult) {
        const resId = `res_${crypto.randomUUID().slice(0, 8)}`
        const grade = computeGrade(percentage, passed)
        db.prepare(
          `INSERT INTO results (
            id, submission_id, attempt_id, exam_id, student_id, score, total_marks,
            percentage, grade, status, published, submitted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        ).run(
          resId,
          resId,
          attempt.id,
          exam.id,
          attempt.student_id,
          obtainedMarks,
          totalMarks,
          percentage,
          grade,
          passed ? "passed" : "failed",
          now
        )
      }
      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      throw err
    }

    return {
      attemptId: attempt.id,
      examId: exam.id,
      totalMarks,
      obtainedMarks,
      correctCount,
      incorrectCount,
      unansweredCount,
      negativeMarks,
      percentage,
      passed,
      submittedAt: now,
    }
  }

  // =========================================================
  // REAL-TIME SSE STREAM
  // =========================================================
  router.get("/v2/realtime/stream", auth, (req, res) => {
    res.setHeader("Content-Type", "text/event-stream")
    res.setHeader("Cache-Control", "no-cache")
    res.setHeader("Connection", "keep-alive")
    res.flushHeaders?.()

    const client = { res, role: req.user.role }
    if (!sseClients.has(req.user.id)) {
      sseClients.set(req.user.id, new Set())
    }
    sseClients.get(req.user.id).add(client)

    res.write(`event: connected\ndata: ${JSON.stringify({ userId: req.user.id })}\n\n`)

    req.on("close", () => {
      const set = sseClients.get(req.user.id)
      if (set) {
        set.delete(client)
        if (set.size === 0) sseClients.delete(req.user.id)
      }
    })
  })

  // =========================================================
  // STUDENT: ELIGIBLE EXAMS, HISTORY, PUBLISHED RESULTS
  // =========================================================
  router.get("/student/exams", auth, authorizeRoles("student"), (req, res) => {
    const exams = db
      .prepare(
        `SELECT e.*, s.name AS subject_name, u.name AS faculty_name,
                (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count,
                (SELECT COALESCE(SUM(q.marks), 0) FROM questions q WHERE q.exam_id = e.id) AS total_marks
         FROM exams e
         LEFT JOIN subjects s ON s.id = e.subject_id
         LEFT JOIN users u ON u.id = e.created_by
         WHERE e.is_published = 1 AND e.status != 'archived'
         ORDER BY e.created_at DESC`
      )
      .all()

    const eligible = []
    for (const ex of exams) {
      const assignments = db
        .prepare("SELECT student_id, department_id FROM exam_assignments WHERE exam_id = ?")
        .all(ex.id)

      // Legacy exams with 0 assignments remain accessible; otherwise check student/dept match
      const isAssigned =
        assignments.length === 0 ||
        assignments.some(
          (a) =>
            a.student_id === req.user.id ||
            (req.user.departmentId && a.department_id === req.user.departmentId)
        )

      if (!isAssigned || Number(ex.question_count) === 0) continue

      const attempts = db
        .prepare("SELECT id, status, started_at, expires_at FROM exam_attempts WHERE exam_id = ? AND student_id = ?")
        .all(ex.id, req.user.id)

      eligible.push({
        id: ex.id,
        title: ex.title,
        description: ex.description,
        instructions: ex.instructions,
        durationMinutes: ex.duration_minutes,
        passingMarks: ex.passing_marks,
        negativeMarking: ex.negative_marking,
        maxAttempts: ex.max_attempts || 3,
        attemptPolicy: ex.attempt_policy || "unlimited",
        scoringPolicy: ex.scoring_policy || "latest",
        requiresAccessCode: Boolean(ex.access_code),
        startTime: ex.start_time,
        endTime: ex.end_time,
        subjectName: ex.subject_name || null,
        facultyName: ex.faculty_name || null,
        questionCount: ex.question_count,
        totalMarks: ex.total_marks,
        proctoringConfig: JSON.parse(ex.proctoring_config_json || "{}"),
        attemptsUsed: attempts.length,
        activeAttemptId: attempts.find((a) => a.status === "in_progress")?.id || null,
      })
    }

    res.json({ exams: eligible })
  })

  router.get("/student/history", auth, authorizeRoles("student"), (req, res) => {
    const rows = db
      .prepare(
        `SELECT a.id AS attempt_id, a.exam_id, a.status AS attempt_status, a.started_at, a.submitted_at,
                e.title AS exam_title, s.name AS subject_name,
                r.id AS result_id, r.score, r.total_marks, r.percentage, r.status AS result_status, r.published
         FROM exam_attempts a
         INNER JOIN exams e ON e.id = a.exam_id
         LEFT JOIN subjects s ON s.id = e.subject_id
         LEFT JOIN results r ON r.attempt_id = a.id
         WHERE a.student_id = ?
         ORDER BY a.started_at DESC`
      )
      .all(req.user.id)
      .map((row) => ({
        attemptId: row.attempt_id,
        examId: row.exam_id,
        examTitle: row.exam_title,
        subjectName: row.subject_name || null,
        attemptStatus: row.attempt_status,
        startedAt: row.started_at,
        submittedAt: row.submitted_at,
        published: Boolean(row.published),
        result: row.published
          ? {
              score: row.score,
              totalMarks: row.total_marks,
              percentage: row.percentage,
              status: row.result_status,
            }
          : null,
      }))

    res.json({ history: rows })
  })

  // =========================================================
  // START OR RESUME ATTEMPT (SERVER-CONTROLLED TIMER)
  // =========================================================
  router.post("/v2/exams/:examId/start", auth, authorizeRoles("student"), (req, res) => {
    const examId = String(req.params.examId || "").trim()
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(examId)
    if (!exam || !exam.is_published || exam.status === "archived") {
      return res.status(404).json({ message: "Examination not found or not published." })
    }

    const assignments = db
      .prepare("SELECT student_id, department_id FROM exam_assignments WHERE exam_id = ?")
      .all(examId)
    const isAssigned =
      assignments.length === 0 ||
      assignments.some(
        (a) =>
          a.student_id === req.user.id ||
          (req.user.departmentId && a.department_id === req.user.departmentId)
      )
    if (!isAssigned) {
      return res.status(403).json({ message: "You are not assigned to this examination." })
    }

    const nowMs = Date.now()
    if (exam.start_time && nowMs < new Date(exam.start_time).getTime()) {
      return res.status(403).json({ message: "Examination has not started yet." })
    }
    if (exam.end_time && nowMs > new Date(exam.end_time).getTime()) {
      return res.status(403).json({ message: "Examination window has ended." })
    }

    // Check existing active attempt for recovery
    let attempt = db
      .prepare("SELECT * FROM exam_attempts WHERE exam_id = ? AND student_id = ? AND status = 'in_progress'")
      .get(examId, req.user.id)

    if (attempt) {
      const expMs = attempt.expires_at ? new Date(attempt.expires_at).getTime() : Infinity
      if (nowMs > expMs) {
        finalizeAttempt(attempt, exam, "submitted")
        return res.status(403).json({ message: "Previous attempt expired and was finalized." })
      }
    } else {
      if (exam.access_code && String(req.body?.accessCode || "").trim() !== exam.access_code) {
        return res.status(403).json({ message: "Invalid examination access code." })
      }
      const policy = exam.attempt_policy || "unlimited"
      if (policy === "single" || policy === "limited") {
        const limit = policy === "single" ? 1 : Math.max(1, Number(exam.max_attempts) || 1)
        const count = db
          .prepare("SELECT COUNT(*) AS c FROM exam_attempts WHERE exam_id = ? AND student_id = ?")
          .get(examId, req.user.id).c
        if (count >= limit) {
          return res.status(403).json({ message: "Maximum permitted attempts reached." })
        }
      }

      const questions = db
        .prepare("SELECT id, options_json FROM questions WHERE exam_id = ? ORDER BY created_at ASC")
        .all(examId)

      const qIds = questions.map((q) => q.id)
      const questionOrder = exam.randomize_questions ? shuffleArray(qIds) : qIds
      const optionOrder = {}
      for (const q of questions) {
        const opts = JSON.parse(q.options_json || "[]")
        optionOrder[q.id] = exam.shuffle_options ? shuffleArray(opts) : opts
      }

      const durationMs = (Number(exam.duration_minutes) || 60) * 60 * 1000
      const latePolicy = exam.late_start_policy || "cutoff_at_end"
      if (latePolicy === "block_insufficient" && exam.end_time) {
        const endMs = new Date(exam.end_time).getTime()
        if (endMs - nowMs < durationMs) {
          return res.status(403).json({ message: "Insufficient time remaining before examination closes." })
        }
      }
      let deadlineMs = nowMs + durationMs
      if (latePolicy !== "full_duration" && exam.end_time) {
        deadlineMs = Math.min(deadlineMs, new Date(exam.end_time).getTime())
      }

      const attemptId = `att_${crypto.randomUUID().slice(0, 8)}`
      const nowIso = new Date(nowMs).toISOString()
      const expiresIso = new Date(deadlineMs).toISOString()

      db.prepare(
        `INSERT INTO exam_attempts (
          id, exam_id, student_id, status, started_at, expires_at,
          question_order_json, option_order_json, last_heartbeat
        ) VALUES (?, ?, ?, 'in_progress', ?, ?, ?, ?, ?)`
      ).run(
        attemptId,
        examId,
        req.user.id,
        nowIso,
        expiresIso,
        JSON.stringify(questionOrder),
        JSON.stringify(optionOrder),
        nowIso
      )

      attempt = db.prepare("SELECT * FROM exam_attempts WHERE id = ?").get(attemptId)
      emitToExamFaculty(examId, "exam_started", {
        examId,
        attemptId,
        studentId: req.user.id,
        studentName: req.user.name,
      })
    }

    // Build ordered questions WITHOUT correct_answer
    const rawQuestions = db
      .prepare("SELECT id, question_text, options_json, marks FROM questions WHERE exam_id = ?")
      .all(examId)
    if (rawQuestions.length === 0) {
      return res.status(400).json({ message: "Examination has no questions and cannot be started." })
    }
    const qMap = new Map(rawQuestions.map((q) => [q.id, q]))
    const qOrder = JSON.parse(attempt.question_order_json || "[]")
    const optOrder = JSON.parse(attempt.option_order_json || "{}")

    const orderedQuestions = (qOrder.length > 0 ? qOrder : rawQuestions.map((q) => q.id))
      .map((qid) => qMap.get(qid))
      .filter(Boolean)
      .map((q) => ({
        id: q.id,
        questionText: q.question_text,
        options: optOrder[q.id] || JSON.parse(q.options_json || "[]"),
        marks: q.marks,
      }))

    const savedRows = db
      .prepare("SELECT question_id, selected_answer FROM student_answers WHERE attempt_id = ?")
      .all(attempt.id)
    const savedAnswers = {}
    for (const r of savedRows) {
      savedAnswers[r.question_id] = r.selected_answer
    }

    const remainingSeconds = Math.max(
      0,
      Math.floor((new Date(attempt.expires_at).getTime() - Date.now()) / 1000)
    )

    res.json({
      attemptId: attempt.id,
      exam: {
        id: exam.id,
        title: exam.title,
        durationMinutes: exam.duration_minutes,
        negativeMarking: exam.negative_marking,
        proctoringConfig: JSON.parse(exam.proctoring_config_json || "{}"),
      },
      remainingSeconds,
      expiresAt: attempt.expires_at,
      questions: orderedQuestions,
      savedAnswers,
    })
  })

  // =========================================================
  // SAVE ANSWER & HEARTBEAT
  // =========================================================
  router.put(
    "/v2/exams/:examId/attempts/:attemptId/answers",
    auth,
    authorizeRoles("student"),
    (req, res) => {
      const { examId, attemptId } = req.params
      const attempt = db
        .prepare("SELECT * FROM exam_attempts WHERE id = ? AND exam_id = ? AND student_id = ?")
        .get(attemptId, examId, req.user.id)

      if (!attempt) {
        return res.status(404).json({ message: "Attempt not found." })
      }
      if (attempt.status !== "in_progress") {
        return res.status(409).json({ message: "Attempt is already finalized." })
      }
      if (attempt.expires_at && Date.now() > new Date(attempt.expires_at).getTime()) {
        const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(examId)
        finalizeAttempt(attempt, exam, "submitted")
        return res.status(403).json({ message: "Attempt deadline has expired." })
      }

      const questionId = String(req.body?.questionId || "").trim()
      const selectedAnswer =
        req.body?.selectedAnswer !== undefined && req.body?.selectedAnswer !== null
          ? String(req.body.selectedAnswer)
          : ""
      const revision = Math.max(1, Number(req.body?.revision) || 1)
      const operationId = req.body?.operationId ? String(req.body.operationId) : null

      if (!questionId) {
        return res.status(400).json({ message: "questionId is required." })
      }

      const existing = db
        .prepare("SELECT revision, last_op_id FROM student_answers WHERE attempt_id = ? AND question_id = ?")
        .get(attemptId, questionId)

      if (existing) {
        if (operationId && existing.last_op_id === operationId) {
          return res.json({ saved: true, deduplicated: true, questionId, revision: existing.revision })
        }
        if (revision < existing.revision) {
          return res.json({ saved: false, stale: true, questionId, currentRevision: existing.revision })
        }
      }

      const now = new Date().toISOString()
      db.prepare(
        `INSERT INTO student_answers (id, attempt_id, question_id, selected_answer, revision, last_op_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(attempt_id, question_id)
         DO UPDATE SET selected_answer = excluded.selected_answer, revision = excluded.revision, last_op_id = excluded.last_op_id, updated_at = excluded.updated_at`
      ).run(`ans_${crypto.randomUUID().slice(0, 8)}`, attemptId, questionId, selectedAnswer, revision, operationId, now)

      db.prepare("UPDATE exam_attempts SET last_heartbeat = ? WHERE id = ?").run(now, attemptId)
      res.json({ saved: true, questionId, revision, updatedAt: now })
    }
  )

  router.post("/v2/attempts/:attemptId/heartbeat", auth, authorizeRoles("student"), (req, res) => {
    const now = new Date().toISOString()
    db.prepare(
      "UPDATE exam_attempts SET last_heartbeat = ? WHERE id = ? AND student_id = ? AND status = 'in_progress'"
    ).run(now, req.params.attemptId, req.user.id)
    res.json({ ok: true, timestamp: now })
  })

  // =========================================================
  // SUBMIT EXAM (IDEMPOTENT)
  // =========================================================
  router.post("/v2/exams/:examId/submit", auth, authorizeRoles("student"), (req, res) => {
    const { examId } = req.params
    const attemptId = String(req.body?.attemptId || "").trim()
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(examId)
    if (!exam) {
      return res.status(404).json({ message: "Examination not found." })
    }

    const attempt = db
      .prepare("SELECT * FROM exam_attempts WHERE id = ? AND exam_id = ? AND student_id = ?")
      .get(attemptId, examId, req.user.id)
    if (!attempt) {
      return res.status(404).json({ message: "Attempt not found." })
    }

    if (attempt.status === "submitted" || attempt.status === "terminated") {
      const existing = db.prepare("SELECT * FROM results WHERE attempt_id = ?").get(attemptId)
      return res.json({
        alreadySubmitted: true,
        submittedAt: attempt.submitted_at,
        published: Boolean(existing?.published),
      })
    }

    const summary = finalizeAttempt(attempt, exam, "submitted")
    emitToExamFaculty(examId, "exam_submitted", {
      examId,
      attemptId,
      studentId: req.user.id,
    })

    res.json({
      submitted: true,
      submittedAt: summary.submittedAt,
      published: false,
      message: "Examination submitted. Results will be visible once published by faculty.",
    })
  })

  // =========================================================
  // PROCTORING EVENTS
  // =========================================================
  router.post(
    "/v2/exams/:examId/attempts/:attemptId/proctoring",
    auth,
    authorizeRoles("student"),
    (req, res) => {
      const { examId, attemptId } = req.params
      const eventType = String(req.body?.eventType || "").trim().toUpperCase()
      if (!eventType) {
        return res.status(400).json({ message: "eventType is required." })
      }
      const now = new Date().toISOString()
      db.prepare(
        `INSERT INTO proctoring_events (id, attempt_id, exam_id, student_id, event_type, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `proc_${crypto.randomUUID().slice(0, 8)}`,
        attemptId,
        examId,
        req.user.id,
        eventType,
        JSON.stringify(req.body?.details || {}),
        now
      )

      if (eventType === "FOCUS_LOST") {
        db.prepare(
          "UPDATE exam_attempts SET focus_violations = focus_violations + 1 WHERE id = ?"
        ).run(attemptId)
      }

      emitToExamFaculty(examId, "proctoring_event", {
        examId,
        attemptId,
        studentId: req.user.id,
        eventType,
        timestamp: now,
      })

      res.status(201).json({ recorded: true, eventType, timestamp: now })
    }
  )

  // =========================================================
  // FACULTY LIVE EXAMINATION CONTROL
  // =========================================================
  router.get(
    "/faculty/exams/:examId/live",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const examId = String(req.params.examId || "").trim()
      const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(examId)
      if (!exam) {
        return res.status(404).json({ message: "Examination not found." })
      }
      if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
        return res.status(403).json({ message: "Access denied." })
      }

      const totalQuestions = db
        .prepare("SELECT COUNT(*) AS c FROM questions WHERE exam_id = ?")
        .get(examId).c

      const attempts = db
        .prepare(
          `SELECT a.*, u.name AS student_name,
                  (SELECT COUNT(*) FROM student_answers sa WHERE sa.attempt_id = a.id AND sa.selected_answer != '') AS answered_count,
                  (SELECT COUNT(*) FROM proctoring_events pe WHERE pe.attempt_id = a.id) AS proctoring_count
           FROM exam_attempts a
           INNER JOIN users u ON u.id = a.student_id
           WHERE a.exam_id = ?
           ORDER BY a.started_at DESC`
        )
        .all(examId)
        .map((a) => ({
          attemptId: a.id,
          studentId: a.student_id,
          studentName: a.student_name,
          status: a.status,
          lastHeartbeat: a.last_heartbeat,
          answeredCount: a.answered_count,
          totalQuestions,
          proctoringCount: a.proctoring_count,
          remainingSeconds: a.expires_at
            ? Math.max(0, Math.floor((new Date(a.expires_at).getTime() - Date.now()) / 1000))
            : 0,
        }))

      res.json({ examId, attempts })
    }
  )

  router.post(
    "/faculty/attempts/:attemptId/warn",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const attempt = db
        .prepare("SELECT a.*, e.created_by FROM exam_attempts a INNER JOIN exams e ON e.id = a.exam_id WHERE a.id = ?")
        .get(req.params.attemptId)
      if (!attempt) {
        return res.status(404).json({ message: "Attempt not found." })
      }
      if (req.user.role === "faculty" && attempt.created_by !== req.user.id) {
        return res.status(403).json({ message: "Access denied." })
      }
      const message = String(req.body?.message || "Please follow examination rules.").trim()
      emitRealtime(attempt.student_id, "exam_warning", {
        attemptId: attempt.id,
        examId: attempt.exam_id,
        message,
        timestamp: new Date().toISOString(),
      })
      res.json({ warned: true, studentId: attempt.student_id, message })
    }
  )

  router.post(
    "/faculty/attempts/:attemptId/terminate",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const attempt = db
        .prepare("SELECT a.*, e.created_by FROM exam_attempts a INNER JOIN exams e ON e.id = a.exam_id WHERE a.id = ?")
        .get(req.params.attemptId)
      if (!attempt) {
        return res.status(404).json({ message: "Attempt not found." })
      }
      if (req.user.role === "faculty" && attempt.created_by !== req.user.id) {
        return res.status(403).json({ message: "Access denied." })
      }
      const reason = String(req.body?.reason || "Terminated by faculty").trim()
      const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(attempt.exam_id)
      finalizeAttempt(attempt, exam, "terminated")
      db.prepare("UPDATE exam_attempts SET termination_reason = ? WHERE id = ?").run(
        reason,
        attempt.id
      )
      emitRealtime(attempt.student_id, "exam_terminated", {
        attemptId: attempt.id,
        examId: attempt.exam_id,
        reason,
      })
      res.json({ terminated: true, attemptId: attempt.id, reason })
    }
  )

  router.post(
    "/faculty/exams/:examId/students/:studentId/grant-attempt",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const { examId, studentId } = req.params
      const exam = db.prepare("SELECT id, created_by, max_attempts FROM exams WHERE id = ?").get(examId)
      if (!exam) {
        return res.status(404).json({ message: "Examination not found." })
      }
      if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
        return res.status(403).json({ message: "Access denied." })
      }
      const nextMax = (Number(exam.max_attempts) || 3) + 1
      db.prepare("UPDATE exams SET max_attempts = ? WHERE id = ?").run(nextMax, examId)
      db.prepare(
        `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
         VALUES (?, ?, ?, 'GRANT_ATTEMPT', 'exam', ?, ?, ?)`
      ).run(
        `audit_${crypto.randomUUID().slice(0, 8)}`,
        req.user.id,
        req.user.role,
        examId,
        JSON.stringify({ studentId, newMaxAttempts: nextMax }),
        new Date().toISOString()
      )
      res.json({ examId, studentId, maxAttempts: nextMax })
    }
  )

  router.get("/student/profile", auth, authorizeRoles("student"), (req, res) => {
    const row = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.phone, u.avatar_data, u.semester, u.section, u.status, d.name AS department_name
         FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?`
      )
      .get(req.user.id)
    if (!row) return res.status(404).json({ message: "Student not found." })
    const corrections = db
      .prepare("SELECT * FROM profile_correction_requests WHERE student_id = ? ORDER BY created_at DESC")
      .all(req.user.id)
    res.json({ profile: row, corrections })
  })

  router.post("/student/profile/corrections", auth, authorizeRoles("student"), (req, res) => {
    const changes = req.body?.requestedChanges || {}
    const reason = String(req.body?.reason || "").trim()
    if (!reason) return res.status(400).json({ message: "Reason is required." })
    const id = `pcr_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO profile_correction_requests (id, student_id, requested_changes_json, reason, status, created_at)
       VALUES (?, ?, ?, ?, 'Pending', ?)`
    ).run(id, req.user.id, JSON.stringify(changes), reason, now)
    res.status(201).json({ request: { id, status: "Pending", created_at: now } })
  })

  router.patch("/student/profile", auth, authorizeRoles("student"), (req, res) => {
    const bcrypt = require("bcryptjs")
    const email = req.body?.email !== undefined ? String(req.body.email).trim() : null
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : null
    const currentPassword = String(req.body?.currentPassword || "")

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Invalid email format." })
    }
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id)
    const isBcrypt = /^\$2[aby]\$/.test(user.password_hash || "")
    const valid = isBcrypt ? bcrypt.compareSync(currentPassword, user.password_hash) : currentPassword === user.password_hash
    if (!valid) {
      return res.status(401).json({ message: "Current password is incorrect." })
    }
    if (email) {
      const dup = db.prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ?").get(email, req.user.id)
      if (dup) return res.status(409).json({ message: "Email address is already in use." })
    }
    db.prepare("UPDATE users SET email = COALESCE(?, email), phone = COALESCE(?, phone), updated_at = ? WHERE id = ?").run(
      email,
      phone,
      new Date().toISOString(),
      req.user.id
    )
    res.json({ updated: true, email: email ?? user.email, phone: phone ?? user.phone })
  })

  router.post("/student/change-password", auth, authorizeRoles("student"), (req, res) => {
    const bcrypt = require("bcryptjs")
    const currentPassword = String(req.body?.currentPassword || "")
    const newPassword = String(req.body?.newPassword || "")
    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." })
    }
    const user = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user.id)
    const isBcrypt = /^\$2[aby]\$/.test(user.password_hash || "")
    const valid = isBcrypt ? bcrypt.compareSync(currentPassword, user.password_hash) : currentPassword === user.password_hash
    if (!valid) {
      return res.status(401).json({ message: "Current password is incorrect." })
    }
    const hash = bcrypt.hashSync(newPassword, 10)
    db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hash, new Date().toISOString(), req.user.id)
    res.json({ updated: true, message: "Password updated successfully." })
  })

  router.patch("/student/profile/email", auth, authorizeRoles("student"), (req, res) => {
    const bcrypt = require("bcryptjs")
    const email = String(req.body?.email || "").trim()
    const currentPassword = String(req.body?.currentPassword || "")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Invalid email format." })
    }
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id)
    const isBcrypt = /^\$2[aby]\$/.test(user.password_hash || "")
    const valid = isBcrypt ? bcrypt.compareSync(currentPassword, user.password_hash) : currentPassword === user.password_hash
    if (!valid) {
      return res.status(401).json({ message: "Current password is incorrect." })
    }
    const dup = db.prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ?").get(email, req.user.id)
    if (dup) {
      return res.status(409).json({ message: "Email address is already in use." })
    }
    db.prepare("UPDATE users SET email = ?, updated_at = ? WHERE id = ?").run(email, new Date().toISOString(), req.user.id)
    res.json({ updated: true, email, verified: false })
  })

  router.post(
    "/v2/exams/:examId/attempts/:attemptId/sync-batch",
    auth,
    authorizeRoles("student"),
    (req, res) => {
      const { examId, attemptId } = req.params
      const attempt = db
        .prepare("SELECT * FROM exam_attempts WHERE id = ? AND exam_id = ? AND student_id = ?")
        .get(attemptId, examId, req.user.id)
      if (!attempt) return res.status(404).json({ message: "Attempt not found." })
      if (attempt.status !== "in_progress") return res.status(409).json({ message: "Attempt already finalized." })
      if (attempt.expires_at && Date.now() > new Date(attempt.expires_at).getTime()) {
        return res.status(403).json({ message: "Attempt deadline has expired." })
      }

      const items = Array.isArray(req.body?.answers) ? req.body.answers : []
      const now = new Date().toISOString()
      let syncedCount = 0
      let skippedStale = 0

      db.exec("BEGIN TRANSACTION;")
      try {
        const upsert = db.prepare(
          `INSERT INTO student_answers (id, attempt_id, question_id, selected_answer, revision, last_op_id, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(attempt_id, question_id)
           DO UPDATE SET selected_answer = excluded.selected_answer, revision = excluded.revision, last_op_id = excluded.last_op_id, updated_at = excluded.updated_at`
        )
        for (const item of items) {
          const qid = String(item.questionId || "").trim()
          if (!qid) continue
          const rev = Math.max(1, Number(item.revision) || 1)
          const opId = item.operationId ? String(item.operationId) : null
          const existing = db
            .prepare("SELECT revision, last_op_id FROM student_answers WHERE attempt_id = ? AND question_id = ?")
            .get(attemptId, qid)
          if (existing && ((opId && existing.last_op_id === opId) || rev < existing.revision)) {
            skippedStale += 1
            continue
          }
          upsert.run(`ans_${crypto.randomUUID().slice(0, 8)}`, attemptId, qid, String(item.selectedAnswer ?? ""), rev, opId, now)
          syncedCount += 1
        }
        db.exec("COMMIT;")
      } catch (err) {
        db.exec("ROLLBACK;")
        return res.status(500).json({ message: err.message })
      }

      res.json({ syncedCount, skippedStale, timestamp: now })
    }
  )

  router.post("/admin/attempts/:attemptId/grant-time", auth, authorizeRoles("admin"), (req, res) => {
    const minutes = Math.max(1, Number(req.body?.minutes) || 0)
    const reason = String(req.body?.reason || "").trim()
    if (!reason) return res.status(400).json({ message: "Reason is required." })
    const attempt = db.prepare("SELECT * FROM exam_attempts WHERE id = ?").get(req.params.attemptId)
    if (!attempt) return res.status(404).json({ message: "Attempt not found." })
    const baseMs = attempt.expires_at ? Math.max(Date.now(), new Date(attempt.expires_at).getTime()) : Date.now()
    const newExpires = new Date(baseMs + minutes * 60 * 1000).toISOString()
    db.prepare("UPDATE exam_attempts SET expires_at = ? WHERE id = ?").run(newExpires, attempt.id)
    res.json({ updated: true, attemptId: attempt.id, expiresAt: newExpires })
  })

  return router
}

module.exports = { createDay3Router }
