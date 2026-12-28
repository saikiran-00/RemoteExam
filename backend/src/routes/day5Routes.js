const express = require("express")
const crypto = require("crypto")
const { authenticate, authorizeRoles } = require("../middleware/auth")

function sanitizeCsvCell(value) {
  const str = String(value ?? "")
  const escaped = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped.replace(/"/g, '""')}"`
  }
  return escaped
}

function createDay5Router(db) {
  const router = express.Router()
  const auth = authenticate(db)

  // =========================================================
  // EXAMINATION & QUESTION-LEVEL ANALYTICS
  // =========================================================
  router.get(
    "/faculty/exams/:examId/analytics",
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

      const assignedStudents = db
        .prepare("SELECT COUNT(DISTINCT student_id) AS c FROM exam_assignments WHERE exam_id = ? AND student_id IS NOT NULL")
        .get(examId).c

      const attempts = db
        .prepare("SELECT * FROM exam_attempts WHERE exam_id = ?")
        .all(examId)
      const submittedAttempts = attempts.filter((a) => a.status === "submitted" || a.status === "terminated")

      const results = db
        .prepare("SELECT * FROM results WHERE exam_id = ?")
        .all(examId)

      const totalAttempted = attempts.length
      const totalSubmitted = submittedAttempts.length
      const totalAbsent = Math.max(0, assignedStudents - totalAttempted)

      let averageMarks = 0
      let highestMarks = 0
      let lowestMarks = 0
      let passCount = 0
      let failCount = 0

      if (results.length > 0) {
        const scores = results.map((r) => Number(r.score) || 0)
        averageMarks = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
        highestMarks = Math.max(...scores)
        lowestMarks = Math.min(...scores)
        passCount = results.filter((r) => r.status === "passed").length
        failCount = results.filter((r) => r.status !== "passed").length
      }

      const passPercentage =
        results.length > 0 ? Math.round((passCount / results.length) * 10000) / 100 : 0

      // Question-level analytics
      const questions = db
        .prepare("SELECT id, question_text, correct_answer, marks FROM questions WHERE exam_id = ?")
        .all(examId)

      const questionAnalytics = questions.map((q) => {
        const answers = db
          .prepare(
            `SELECT sa.selected_answer FROM student_answers sa
             INNER JOIN exam_attempts ea ON ea.id = sa.attempt_id
             WHERE ea.exam_id = ? AND sa.question_id = ?`
          )
          .all(examId, q.id)

        const totalAnswered = answers.filter((a) => a.selected_answer !== "" && a.selected_answer !== null).length
        const correctCount = answers.filter((a) => String(a.selected_answer) === String(q.correct_answer)).length
        const incorrectCount = Math.max(0, totalAnswered - correctCount)
        const unansweredCount = Math.max(0, totalSubmitted - totalAnswered)
        const correctPercentage =
          totalSubmitted > 0 ? Math.round((correctCount / totalSubmitted) * 10000) / 100 : 0

        return {
          questionId: q.id,
          questionText: q.question_text,
          marks: q.marks,
          totalAnswered,
          correctCount,
          incorrectCount,
          unansweredCount,
          correctPercentage,
        }
      })

      res.json({
        examId,
        examTitle: exam.title,
        summary: {
          totalAssigned: assignedStudents,
          totalAttempted,
          totalSubmitted,
          totalAbsent,
          averageMarks,
          highestMarks,
          lowestMarks,
          passCount,
          failCount,
          passPercentage,
        },
        questionAnalytics,
      })
    }
  )

  // =========================================================
  // DETAILED PROCTORING REPORT & FACULTY REVIEW
  // =========================================================
  router.get(
    "/faculty/attempts/:attemptId/proctoring-report",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const attemptId = String(req.params.attemptId || "").trim()
      const attempt = db
        .prepare(
          `SELECT a.*, e.title AS exam_title, e.created_by, u.name AS student_name
           FROM exam_attempts a
           INNER JOIN exams e ON e.id = a.exam_id
           INNER JOIN users u ON u.id = a.student_id
           WHERE a.id = ?`
        )
        .get(attemptId)

      if (!attempt) {
        return res.status(404).json({ message: "Attempt not found." })
      }
      if (req.user.role === "faculty" && attempt.created_by !== req.user.id) {
        return res.status(403).json({ message: "Access denied." })
      }

      const events = db
        .prepare("SELECT * FROM proctoring_events WHERE attempt_id = ? ORDER BY created_at ASC")
        .all(attemptId)

      const review = db
        .prepare("SELECT * FROM proctoring_reviews WHERE attempt_id = ?")
        .get(attemptId)

      res.json({
        attemptId,
        examId: attempt.exam_id,
        examTitle: attempt.exam_title,
        studentId: attempt.student_id,
        studentName: attempt.student_name,
        startedAt: attempt.started_at,
        submittedAt: attempt.submitted_at,
        status: attempt.status,
        totalEvents: events.length,
        timeline: events,
        review: review || { status: "not_reviewed", notes: "" },
      })
    }
  )

  router.put(
    "/faculty/attempts/:attemptId/review",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const attemptId = String(req.params.attemptId || "").trim()
      const attempt = db
        .prepare(
          `SELECT a.id, a.exam_id, e.created_by FROM exam_attempts a
           INNER JOIN exams e ON e.id = a.exam_id WHERE a.id = ?`
        )
        .get(attemptId)

      if (!attempt) {
        return res.status(404).json({ message: "Attempt not found." })
      }
      if (req.user.role === "faculty" && attempt.created_by !== req.user.id) {
        return res.status(403).json({ message: "Access denied." })
      }

      const status = String(req.body?.status || "not_reviewed").trim()
      if (!["not_reviewed", "no_action", "further_review", "resolved"].includes(status)) {
        return res.status(400).json({ message: "Invalid review status." })
      }
      const notes = String(req.body?.notes || "").trim()
      const now = new Date().toISOString()

      db.prepare(
        `INSERT INTO proctoring_reviews (id, attempt_id, exam_id, reviewer_id, status, notes, reviewed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(attempt_id)
         DO UPDATE SET reviewer_id = excluded.reviewer_id, status = excluded.status, notes = excluded.notes, reviewed_at = excluded.reviewed_at`
      ).run(`rev_${crypto.randomUUID().slice(0, 8)}`, attemptId, attempt.exam_id, req.user.id, status, notes, now)

      res.json({ attemptId, status, notes, reviewerId: req.user.id, reviewedAt: now })
    }
  )

  // =========================================================
  // CSV EXPORT (WITH FORMULA INJECTION PROTECTION)
  // =========================================================
  router.get(
    "/faculty/exams/:examId/export/results.csv",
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

      const rows = db
        .prepare(
          `SELECT r.student_id, u.name AS student_name, r.score, r.total_marks, r.percentage, r.status, r.submitted_at
           FROM results r
           INNER JOIN users u ON u.id = r.student_id
           WHERE r.exam_id = ?
           ORDER BY r.submitted_at DESC`
        )
        .all(examId)

      const header = ["Student ID", "Student Name", "Score", "Total Marks", "Percentage", "Status", "Submitted At"]
        .map(sanitizeCsvCell)
        .join(",")

      const lines = rows.map((r) =>
        [r.student_id, r.student_name, r.score, r.total_marks, `${r.percentage}%`, r.status, r.submitted_at]
          .map(sanitizeCsvCell)
          .join(",")
      )

      const csv = [header, ...lines].join("\n")
      res.setHeader("Content-Type", "text/csv; charset=utf-8")
      res.setHeader("Content-Disposition", `attachment; filename="exam_${examId}_results.csv"`)
      res.send(csv)
    }
  )

  // =========================================================
  // ADMIN: EXAMINATION REPORTS & SCORE MANAGEMENT
  // =========================================================
  router.get("/admin/reports", auth, authorizeRoles("admin"), (req, res) => {
    const includeDeleted = req.query.includeDeleted === "true"
    const rows = db
      .prepare(
        `SELECT r.*, u.name AS student_name, e.title AS exam_title, e.passing_marks,
                (SELECT COUNT(*) FROM proctoring_events pe WHERE pe.attempt_id = r.attempt_id AND pe.event_type = 'FOCUS_LOST') AS focus_alerts,
                (SELECT COUNT(*) FROM proctoring_events pe WHERE pe.attempt_id = r.attempt_id AND pe.event_type = 'MULTIPLE_FACES') AS multi_face_alerts,
                (SELECT COUNT(*) FROM proctoring_events pe WHERE pe.attempt_id = r.attempt_id AND pe.event_type = 'FACE_ABSENT') AS face_absent_alerts,
                (SELECT COUNT(*) FROM proctoring_events pe WHERE pe.attempt_id = r.attempt_id AND pe.event_type = 'AUDIO_ACTIVITY') AS audio_alerts
         FROM results r
         INNER JOIN users u ON u.id = r.student_id
         INNER JOIN exams e ON e.id = r.exam_id
         ${includeDeleted ? "" : "WHERE r.deleted_at IS NULL"}
         ORDER BY r.submitted_at DESC`
      )
      .all()
    res.json({ reports: rows })
  })

  router.patch("/admin/reports/:resultId/score", auth, authorizeRoles("admin"), (req, res) => {
    const resultId = String(req.params.resultId || "").trim()
    const newScore = Number(req.body?.score)
    const reason = String(req.body?.reason || "").trim()
    if (!reason) {
      return res.status(400).json({ message: "Modification reason is required." })
    }
    const existing = db
      .prepare("SELECT r.*, e.passing_marks FROM results r INNER JOIN exams e ON e.id = r.exam_id WHERE r.id = ?")
      .get(resultId)
    if (!existing) {
      return res.status(404).json({ message: "Report not found." })
    }
    if (!Number.isFinite(newScore) || newScore < 0 || newScore > existing.total_marks) {
      return res.status(400).json({ message: `Score must be between 0 and ${existing.total_marks}.` })
    }
    const originalScore = existing.original_score !== null ? existing.original_score : existing.score
    const percentage = existing.total_marks > 0 ? Math.round((newScore / existing.total_marks) * 10000) / 100 : 0
    const passingThreshold = Number(existing.passing_marks) || 0
    const passed = passingThreshold === 0
      ? true
      : (passingThreshold > totalMarks && totalMarks > 0 ? percentage >= passingThreshold : newScore >= passingThreshold)
    const status = passingThreshold === 0 ? "score_only" : (passed ? "passed" : "failed")
    const now = new Date().toISOString()

    db.prepare(
      `UPDATE results
       SET score = ?, original_score = ?, modified_score = ?, modification_reason = ?,
           modified_by = ?, modified_at = ?, percentage = ?, status = ?
       WHERE id = ?`
    ).run(newScore, originalScore, newScore, reason, req.user.id, now, percentage, status, resultId)

    db.prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, 'MODIFY_SCORE', 'result', ?, ?, ?)`
    ).run(`audit_${crypto.randomUUID().slice(0, 8)}`, req.user.id, req.user.role, resultId, JSON.stringify({ originalScore, newScore, reason }), now)

    res.json({ id: resultId, score: newScore, originalScore, percentage, status })
  })

  router.delete("/admin/reports/:resultId", auth, authorizeRoles("admin"), (req, res) => {
    const resultId = String(req.params.resultId || "").trim()
    db.prepare("UPDATE results SET deleted_at = ? WHERE id = ?").run(new Date().toISOString(), resultId)
    res.json({ deleted: true, id: resultId })
  })

  router.post("/admin/reports/:resultId/restore", auth, authorizeRoles("admin"), (req, res) => {
    const resultId = String(req.params.resultId || "").trim()
    db.prepare("UPDATE results SET deleted_at = NULL WHERE id = ?").run(resultId)
    res.json({ restored: true, id: resultId })
  })

  return router
}

module.exports = { createDay5Router, sanitizeCsvCell }
