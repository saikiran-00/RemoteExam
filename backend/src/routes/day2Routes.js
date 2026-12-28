const express = require("express")
const crypto = require("crypto")
const { authenticate, authorizeRoles } = require("../middleware/auth")

function createDay2Router(db) {
  const router = express.Router()
  const auth = authenticate(db)

  // =========================================================
  // ADMIN OVERVIEW & AUDIT LOGS
  // =========================================================
  router.get("/admin/overview", auth, authorizeRoles("admin"), (req, res) => {
    const totalStudents = db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student'")
      .get().c
    const totalFaculty = db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'faculty'")
      .get().c
    const totalDepartments = db
      .prepare("SELECT COUNT(*) AS c FROM departments")
      .get().c
    const totalSubjects = db
      .prepare("SELECT COUNT(*) AS c FROM subjects")
      .get().c
    const totalExams = db
      .prepare("SELECT COUNT(*) AS c FROM exams")
      .get().c
    const completedAttempts = db
      .prepare("SELECT COUNT(*) AS c FROM exam_attempts WHERE status = 'submitted'")
      .get().c
    const activeAttempts = db
      .prepare("SELECT COUNT(*) AS c FROM exam_attempts WHERE status = 'in_progress'")
      .get().c
    const pendingResults = db
      .prepare("SELECT COUNT(*) AS c FROM results WHERE published = 0 AND deleted_at IS NULL")
      .get().c
    const pendingCorrections = db
      .prepare("SELECT COUNT(*) AS c FROM profile_correction_requests WHERE status = 'Pending'")
      .get().c
    const pendingTickets = db
      .prepare("SELECT COUNT(*) AS c FROM support_tickets WHERE status IN ('Open', 'In Progress')")
      .get().c
    const pendingAppeals = db
      .prepare("SELECT COUNT(*) AS c FROM integrity_appeals WHERE status = 'Pending'")
      .get().c

    const recentExams = db
      .prepare(
        `SELECT id, title, status, is_published, duration_minutes, created_by, created_at
         FROM exams ORDER BY created_at DESC LIMIT 5`
      )
      .all()

    const recentAuditLogs = db
      .prepare(
        `SELECT id, actor_id, actor_role, action, target_type, target_id, created_at
         FROM audit_logs ORDER BY created_at DESC LIMIT 10`
      )
      .all()

    const examStatusSummary = db
      .prepare("SELECT status, COUNT(*) AS count FROM exams GROUP BY status")
      .all()

    res.json({
      stats: {
        totalStudents,
        totalFaculty,
        totalDepartments,
        totalSubjects,
        totalExams,
        completedAttempts,
        activeAttempts,
        pendingResults,
        pendingCorrections,
        pendingTickets,
        pendingAppeals,
      },
      recentExams,
      recentAuditLogs,
      examStatusSummary,
    })
  })

  // =========================================================
  // DEPARTMENT & SUBJECT EDIT / DELETE
  // =========================================================
  router.patch("/admin/departments/:id", auth, authorizeRoles("admin"), (req, res) => {
    const id = String(req.params.id || "").trim()
    const existing = db.prepare("SELECT * FROM departments WHERE id = ?").get(id)
    if (!existing) {
      return res.status(404).json({ message: "Department not found." })
    }
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name
    const code = req.body?.code !== undefined ? String(req.body.code).trim().toUpperCase() : existing.code
    if (!name || !code) {
      return res.status(400).json({ message: "Department name and code are required." })
    }
    const dup = db
      .prepare("SELECT id FROM departments WHERE (code = ? OR name = ?) AND id != ?")
      .get(code, name, id)
    if (dup) {
      return res.status(409).json({ message: "Department name or code already exists." })
    }
    db.prepare("UPDATE departments SET name = ?, code = ? WHERE id = ?").run(name, code, id)
    res.json({ department: { id, name, code, created_at: existing.created_at } })
  })

  router.delete("/admin/departments/:id", auth, authorizeRoles("admin"), (req, res) => {
    const id = String(req.params.id || "").trim()
    const examRef = db.prepare("SELECT id FROM exams WHERE department_id = ? LIMIT 1").get(id)
    const userRef = db.prepare("SELECT id FROM users WHERE department_id = ? LIMIT 1").get(id)
    if (examRef || userRef) {
      return res.status(409).json({
        message: "Cannot delete department referenced by existing users or examinations.",
      })
    }
    db.prepare("DELETE FROM departments WHERE id = ?").run(id)
    res.json({ deleted: true, id })
  })

  router.patch("/admin/subjects/:id", auth, authorizeRoles("admin"), (req, res) => {
    const id = String(req.params.id || "").trim()
    const existing = db.prepare("SELECT * FROM subjects WHERE id = ?").get(id)
    if (!existing) {
      return res.status(404).json({ message: "Subject not found." })
    }
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name
    const code = req.body?.code !== undefined ? String(req.body.code).trim().toUpperCase() : existing.code
    const departmentId =
      req.body?.departmentId !== undefined
        ? req.body.departmentId
          ? String(req.body.departmentId).trim()
          : null
        : existing.department_id

    if (!name || !code) {
      return res.status(400).json({ message: "Subject name and code are required." })
    }
    const dup = db.prepare("SELECT id FROM subjects WHERE code = ? AND id != ?").get(code, id)
    if (dup) {
      return res.status(409).json({ message: "Subject code already exists." })
    }
    db.prepare("UPDATE subjects SET name = ?, code = ?, department_id = ? WHERE id = ?").run(
      name,
      code,
      departmentId,
      id
    )
    res.json({ subject: { id, name, code, department_id: departmentId } })
  })

  router.delete("/admin/subjects/:id", auth, authorizeRoles("admin"), (req, res) => {
    const id = String(req.params.id || "").trim()
    const examRef = db.prepare("SELECT id FROM exams WHERE subject_id = ? LIMIT 1").get(id)
    const qbRef = db.prepare("SELECT id FROM question_bank WHERE subject_id = ? LIMIT 1").get(id)
    if (examRef || qbRef) {
      return res.status(409).json({
        message: "Cannot delete subject referenced by existing examinations or question bank.",
      })
    }
    db.prepare("DELETE FROM subjects WHERE id = ?").run(id)
    res.json({ deleted: true, id })
  })

  // =========================================================
  // FACULTY OVERVIEW
  // =========================================================
  router.get("/faculty/overview", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const isAdmin = req.user.role === "admin"
    const exams = isAdmin
      ? db.prepare("SELECT * FROM exams ORDER BY created_at DESC").all()
      : db.prepare("SELECT * FROM exams WHERE created_by = ? ORDER BY created_at DESC").all(req.user.id)

    const examIds = exams.map((e) => e.id)
    const draftExams = exams.filter((e) => !e.is_published && e.status !== "archived").length
    const publishedExams = exams.filter((e) => Boolean(e.is_published)).length
    const activeExams = exams.filter((e) => e.status === "active" && Boolean(e.is_published)).length
    const completedExams = exams.filter((e) => e.status === "completed").length

    let totalAssignedStudents = 0
    let recentAttempts = []
    if (examIds.length > 0) {
      const placeholders = examIds.map(() => "?").join(",")
      totalAssignedStudents = db
        .prepare(`SELECT COUNT(DISTINCT student_id) AS c FROM exam_assignments WHERE exam_id IN (${placeholders})`)
        .get(...examIds).c
      recentAttempts = db
        .prepare(
          `SELECT a.id, a.exam_id, a.student_id, a.status, a.started_at, a.submitted_at, a.focus_violations
           FROM exam_attempts a WHERE a.exam_id IN (${placeholders})
           ORDER BY a.started_at DESC LIMIT 10`
        )
        .all(...examIds)
    }

    res.json({
      stats: {
        myExams: exams.length,
        draftExams,
        publishedExams,
        activeExams,
        completedExams,
        totalAssignedStudents,
      },
      exams,
      recentAttempts,
    })
  })

  // =========================================================
  // QUESTION BANK
  // =========================================================
  router.get("/question-bank", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const search = String(req.query.search || "").trim().toLowerCase()
    const subjectId = String(req.query.subjectId || "").trim()
    const topic = String(req.query.topic || "").trim().toLowerCase()
    const difficulty = String(req.query.difficulty || "").trim().toLowerCase()
    const includeArchived = req.query.includeArchived === "true"

    let sql = `
      SELECT qb.*, s.name AS subject_name
      FROM question_bank qb
      LEFT JOIN subjects s ON s.id = qb.subject_id
      WHERE 1=1
    `
    const params = []
    if (!includeArchived) {
      sql += " AND qb.is_archived = 0"
    }
    if (subjectId) {
      sql += " AND qb.subject_id = ?"
      params.push(subjectId)
    }
    if (topic) {
      sql += " AND LOWER(qb.topic) LIKE ?"
      params.push(`%${topic}%`)
    }
    if (["easy", "medium", "hard"].includes(difficulty)) {
      sql += " AND qb.difficulty = ?"
      params.push(difficulty)
    }
    if (search) {
      sql += " AND (LOWER(qb.question_text) LIKE ? OR LOWER(qb.topic) LIKE ?)"
      params.push(`%${search}%`, `%${search}%`)
    }
    sql += " ORDER BY qb.created_at DESC"

    const rows = db.prepare(sql).all(...params).map((q) => ({
      id: q.id,
      questionText: q.question_text,
      questionType: q.question_type,
      options: JSON.parse(q.options_json || "[]"),
      correctAnswer: q.correct_answer,
      marks: q.marks,
      subjectId: q.subject_id,
      subjectName: q.subject_name || null,
      topic: q.topic,
      difficulty: q.difficulty,
      explanation: q.explanation,
      createdBy: q.created_by,
      isArchived: Boolean(q.is_archived),
      createdAt: q.created_at,
    }))
    res.json({ questions: rows })
  })

  router.post("/question-bank", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const questionText = String(req.body?.questionText || "").trim()
    const questionType = req.body?.questionType === "TRUE_FALSE" ? "TRUE_FALSE" : "MCQ"
    const options =
      questionType === "TRUE_FALSE"
        ? ["True", "False"]
        : Array.isArray(req.body?.options)
          ? req.body.options.map((o) => String(o).trim()).filter(Boolean)
          : []
    const correctAnswer = String(req.body?.correctAnswer || "").trim()
    const marks = Math.max(1, Number(req.body?.marks) || 1)
    const subjectId = req.body?.subjectId ? String(req.body.subjectId).trim() : null
    const topic = String(req.body?.topic || "").trim()
    const difficulty = ["easy", "medium", "hard"].includes(req.body?.difficulty)
      ? req.body.difficulty
      : "medium"
    const explanation = String(req.body?.explanation || "").trim()

    if (!questionText) {
      return res.status(400).json({ message: "Question text is required." })
    }
    if (options.length < 2) {
      return res.status(400).json({ message: "At least 2 answer options are required." })
    }
    if (!correctAnswer || !options.includes(correctAnswer)) {
      return res.status(400).json({ message: "Correct answer must match one of the options." })
    }

    const id = `qb_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO question_bank (
        id, question_text, question_type, options_json, correct_answer, marks,
        subject_id, topic, difficulty, explanation, created_by, is_archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(
      id,
      questionText,
      questionType,
      JSON.stringify(options),
      correctAnswer,
      marks,
      subjectId,
      topic,
      difficulty,
      explanation,
      req.user.id,
      now,
      now
    )

    res.status(201).json({
      question: {
        id,
        questionText,
        questionType,
        options,
        correctAnswer,
        marks,
        subjectId,
        topic,
        difficulty,
        explanation,
        createdBy: req.user.id,
        isArchived: false,
        createdAt: now,
      },
    })
  })

  router.delete("/question-bank/:id", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const id = String(req.params.id || "").trim()
    const existing = db.prepare("SELECT * FROM question_bank WHERE id = ?").get(id)
    if (!existing) {
      return res.status(404).json({ message: "Question not found." })
    }
    if (req.user.role === "faculty" && existing.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }
    db.prepare("UPDATE question_bank SET is_archived = 1, updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      id
    )
    res.json({ archived: true, id })
  })

  // =========================================================
  // ADVANCED EXAMINATION CREATION & LIFECYCLE
  // =========================================================
  router.post("/v2/exams", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const title = String(req.body?.title || "").trim()
    if (!title) {
      return res.status(400).json({ message: "Examination title is required." })
    }

    const id = `exam_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    const isPublished = req.body?.isPublished ? 1 : 0
    const status = isPublished ? "published" : "draft"

    const questions = Array.isArray(req.body?.questions) ? req.body.questions : []
    if (isPublished && questions.length === 0) {
      return res.status(400).json({ message: "Cannot publish an examination with zero questions." })
    }
    const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds : []
    const departmentIds = Array.isArray(req.body?.departmentIds) ? req.body.departmentIds : []

    db.exec("BEGIN TRANSACTION;")
    try {
      db.prepare(
        `INSERT INTO exams (
          id, title, description, duration_minutes, type, status, is_published,
          created_by, department_id, subject_id, instructions, start_time, end_time,
          passing_marks, access_code, max_attempts, attempt_policy, scoring_policy, late_start_policy, randomize_questions, shuffle_options,
          negative_marking, proctoring_config_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        title,
        String(req.body?.description || "").trim(),
        Math.max(1, Number(req.body?.durationMinutes) || 60),
        String(req.body?.type || "MCQ"),
        status,
        isPublished,
        req.user.id,
        req.body?.departmentId || req.user.departmentId || null,
        req.body?.subjectId || null,
        String(req.body?.instructions || "").trim(),
        req.body?.startTime || null,
        req.body?.endTime || null,
        Number(req.body?.passingMarks) || 0,
        req.body?.accessCode ? String(req.body.accessCode).trim() : null,
        Math.max(1, Number(req.body?.maxAttempts) || 3),
        ["single", "limited", "unlimited"].includes(req.body?.attemptPolicy) ? req.body.attemptPolicy : "unlimited",
        ["highest", "latest", "first", "average"].includes(req.body?.scoringPolicy) ? req.body.scoringPolicy : "latest",
        ["full_duration", "cutoff_at_end", "block_insufficient"].includes(req.body?.lateStartPolicy) ? req.body.lateStartPolicy : "cutoff_at_end",
        req.body?.randomizeQuestions ? 1 : 0,
        req.body?.shuffleOptions ? 1 : 0,
        Number(req.body?.negativeMarking) || 0,
        JSON.stringify(req.body?.proctoringConfig || {}),
        now,
        now
      )

      const insertQ = db.prepare(
        `INSERT INTO questions (id, exam_id, question_text, options_json, correct_answer, marks, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      for (const q of questions) {
        insertQ.run(
          `q_${crypto.randomUUID().slice(0, 8)}`,
          id,
          String(q.questionText || q.question || "").trim(),
          JSON.stringify(Array.isArray(q.options) ? q.options : []),
          String(q.correctAnswer || "").trim(),
          Math.max(1, Number(q.marks) || 1),
          req.user.id,
          now
        )
      }

      const insertAssign = db.prepare(
        `INSERT INTO exam_assignments (id, exam_id, student_id, department_id, assigned_by, assigned_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      for (const sid of studentIds) {
        insertAssign.run(`assign_${crypto.randomUUID().slice(0, 8)}`, id, String(sid), null, req.user.id, now)
      }
      for (const did of departmentIds) {
        insertAssign.run(`assign_${crypto.randomUUID().slice(0, 8)}`, id, null, String(did), req.user.id, now)
      }

      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      return res.status(500).json({ message: err.message })
    }

    res.status(201).json({
      exam: { id, title, status, isPublished: Boolean(isPublished), createdAt: now },
    })
  })

  router.patch("/v2/exams/:examId/lifecycle", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const examId = String(req.params.examId || "").trim()
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(examId)
    if (!exam) {
      return res.status(404).json({ message: "Exam not found." })
    }
    if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }
    const nextStatus = String(req.body?.status || "").trim().toLowerCase()
    if (!["draft", "published", "upcoming", "active", "completed", "archived"].includes(nextStatus)) {
      return res.status(400).json({ message: "Invalid lifecycle status." })
    }
    const isPublished = ["published", "upcoming", "active", "completed"].includes(nextStatus) ? 1 : 0
    db.prepare("UPDATE exams SET status = ?, is_published = ?, updated_at = ? WHERE id = ?").run(
      nextStatus,
      isPublished,
      new Date().toISOString(),
      examId
    )
    res.json({ id: examId, status: nextStatus, isPublished: Boolean(isPublished) })
  })

  router.patch("/v2/results/:resultId/publish", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const resultId = String(req.params.resultId || "").trim()
    const published = req.body?.published ? 1 : 0
    const existing = db.prepare("SELECT * FROM results WHERE id = ?").get(resultId)
    if (!existing) {
      return res.status(404).json({ message: "Result not found." })
    }
    db.prepare("UPDATE results SET published = ? WHERE id = ?").run(published, resultId)
    res.json({ id: resultId, published: Boolean(published) })
  })

  router.post("/v2/results/bulk-publish", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const resultIds = Array.isArray(req.body?.resultIds) ? req.body.resultIds.map(String) : []
    const published = req.body?.published !== false ? 1 : 0
    const upd = db.prepare("UPDATE results SET published = ? WHERE id = ?")
    let updated = 0
    db.exec("BEGIN TRANSACTION;")
    try {
      for (const rid of resultIds) {
        const info = upd.run(published, rid)
        if (info.changes > 0) updated += 1
      }
      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      return res.status(500).json({ message: err.message })
    }
    res.json({ updatedCount: updated, published: Boolean(published) })
  })

  // =========================================================
  // ADMIN: EXAMINATION MANAGEMENT & SAFE DELETION
  // =========================================================
  router.get("/admin/exams", auth, authorizeRoles("admin"), (req, res) => {
    const rows = db
      .prepare(
        `SELECT e.*, s.name AS subject_name, d.name AS department_name,
                (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) AS question_count,
                (SELECT COALESCE(SUM(q.marks), 0) FROM questions q WHERE q.exam_id = e.id) AS total_marks,
                (SELECT COUNT(*) FROM exam_assignments ea WHERE ea.exam_id = e.id) AS assigned_count,
                (SELECT COUNT(*) FROM exam_attempts ea WHERE ea.exam_id = e.id) AS attempt_count
         FROM exams e
         LEFT JOIN subjects s ON s.id = e.subject_id
         LEFT JOIN departments d ON d.id = e.department_id
         ORDER BY e.created_at DESC`
      )
      .all()
    res.json({ exams: rows })
  })

  router.delete("/v2/exams/:examId", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const examId = String(req.params.examId || "").trim()
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(examId)
    if (!exam) {
      return res.status(404).json({ message: "Examination not found." })
    }
    if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }
    const activeAttempt = db
      .prepare("SELECT id FROM exam_attempts WHERE exam_id = ? AND status = 'in_progress' LIMIT 1")
      .get(examId)
    if (activeAttempt) {
      return res.status(409).json({ message: "Cannot delete examination while students have active attempts." })
    }
    const anyAttempt = db
      .prepare("SELECT id FROM exam_attempts WHERE exam_id = ? LIMIT 1")
      .get(examId)
    if (anyAttempt) {
      db.prepare("UPDATE exams SET status = 'archived', is_published = 0, updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        examId
      )
      return res.json({ deleted: true, archived: true, id: examId })
    }
    db.prepare("DELETE FROM exams WHERE id = ?").run(examId)
    res.json({ deleted: true, archived: false, id: examId })
  })

  // =========================================================
  // SUBJECT-WISE STUDENT ENROLLMENT
  // =========================================================
  router.get("/admin/subjects/:subjectId/enrollments", auth, authorizeRoles("admin", "faculty"), (req, res) => {
    const rows = db
      .prepare(
        `SELECT se.id, se.subject_id, se.student_id, se.enrolled_at, u.name AS student_name, u.department_id, u.semester, u.section
         FROM subject_enrollments se
         INNER JOIN users u ON u.id = se.student_id
         WHERE se.subject_id = ?
         ORDER BY u.name ASC`
      )
      .all(req.params.subjectId)
    res.json({ enrollments: rows })
  })

  router.post("/admin/subjects/:subjectId/enrollments", auth, authorizeRoles("admin"), (req, res) => {
    const subjectId = String(req.params.subjectId || "").trim()
    const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds.map(String) : []
    const now = new Date().toISOString()

    let targets = studentIds
    if (targets.length === 0 && (req.body?.departmentId || req.body?.semester || req.body?.section)) {
      let sql = "SELECT id FROM users WHERE role = 'student' AND status = 'active'"
      const params = []
      if (req.body.departmentId) {
        sql += " AND department_id = ?"
        params.push(String(req.body.departmentId))
      }
      if (req.body.semester) {
        sql += " AND semester = ?"
        params.push(String(req.body.semester))
      }
      if (req.body.section) {
        sql += " AND section = ?"
        params.push(String(req.body.section))
      }
      targets = db.prepare(sql).all(...params).map((r) => r.id)
    }

    const insert = db.prepare(
      `INSERT OR IGNORE INTO subject_enrollments (id, subject_id, student_id, enrolled_by, enrolled_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    let added = 0
    for (const sid of targets) {
      const info = insert.run(`enr_${crypto.randomUUID().slice(0, 8)}`, subjectId, sid, req.user.id, now)
      if (info.changes > 0) added += 1
    }
    res.status(201).json({ subjectId, enrolledCount: added })
  })

  router.delete("/admin/subjects/:subjectId/enrollments/:studentId", auth, authorizeRoles("admin"), (req, res) => {
    db.prepare("DELETE FROM subject_enrollments WHERE subject_id = ? AND student_id = ?").run(
      req.params.subjectId,
      req.params.studentId
    )
    res.json({ removed: true })
  })

  // =========================================================
  // EXAM DETAILS, EDIT, QUESTIONS, ASSIGNMENTS & DUPLICATE
  // =========================================================
  router.get("/v2/exams/:examId", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(req.params.examId)
    if (!exam) return res.status(404).json({ message: "Examination not found." })
    if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }
    const questions = db.prepare("SELECT * FROM questions WHERE exam_id = ? ORDER BY created_at ASC").all(exam.id)
    const assignments = db.prepare("SELECT student_id, department_id FROM exam_assignments WHERE exam_id = ?").all(exam.id)
    res.json({
      exam,
      questions: questions.map((q) => ({
        id: q.id,
        questionText: q.question_text,
        options: JSON.parse(q.options_json || "[]"),
        correctAnswer: q.correct_answer,
        marks: q.marks,
      })),
      studentIds: assignments.map((a) => a.student_id).filter(Boolean),
    })
  })

  router.patch("/v2/exams/:examId", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(req.params.examId)
    if (!exam) return res.status(404).json({ message: "Examination not found." })
    if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }
    const now = new Date().toISOString()
    db.prepare(
      `UPDATE exams SET title = ?, subject_id = ?, department_id = ?, instructions = ?,
       duration_minutes = ?, start_time = ?, end_time = ?, passing_marks = ?, max_attempts = ?,
       randomize_questions = ?, shuffle_options = ?, updated_at = ? WHERE id = ?`
    ).run(
      req.body?.title !== undefined ? String(req.body.title).trim() : exam.title,
      req.body?.subjectId !== undefined ? req.body.subjectId || null : exam.subject_id,
      req.body?.departmentId !== undefined ? req.body.departmentId || null : exam.department_id,
      req.body?.instructions !== undefined ? String(req.body.instructions) : exam.instructions,
      req.body?.durationMinutes !== undefined ? Math.max(1, Number(req.body.durationMinutes)) : exam.duration_minutes,
      req.body?.startTime !== undefined ? req.body.startTime : exam.start_time,
      req.body?.endTime !== undefined ? req.body.endTime : exam.end_time,
      req.body?.passingMarks !== undefined ? Number(req.body.passingMarks) : exam.passing_marks,
      req.body?.maxAttempts !== undefined ? Number(req.body.maxAttempts) : exam.max_attempts,
      req.body?.randomizeQuestions !== undefined ? (req.body.randomizeQuestions ? 1 : 0) : exam.randomize_questions,
      req.body?.shuffleOptions !== undefined ? (req.body.shuffleOptions ? 1 : 0) : exam.shuffle_options,
      now,
      exam.id
    )
    res.json({ updated: true, id: exam.id })
  })

  router.put("/v2/exams/:examId/questions", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(req.params.examId)
    if (!exam) return res.status(404).json({ message: "Examination not found." })
    if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }
    const active = db.prepare("SELECT id FROM exam_attempts WHERE exam_id = ? AND status = 'in_progress' LIMIT 1").get(exam.id)
    if (active) {
      return res.status(409).json({ message: "Cannot modify questions while students have active attempts." })
    }
    const questions = Array.isArray(req.body?.questions) ? req.body.questions : []
    const now = new Date().toISOString()
    db.exec("BEGIN TRANSACTION;")
    try {
      db.prepare("DELETE FROM questions WHERE exam_id = ?").run(exam.id)
      const ins = db.prepare(
        "INSERT INTO questions (id, exam_id, question_text, options_json, correct_answer, marks, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      )
      for (const q of questions) {
        ins.run(
          `q_${crypto.randomUUID().slice(0, 8)}`,
          exam.id,
          String(q.questionText || "").trim(),
          JSON.stringify(Array.isArray(q.options) ? q.options : []),
          String(q.correctAnswer || "").trim(),
          Math.max(1, Number(q.marks) || 1),
          req.user.id,
          now
        )
      }
      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      return res.status(500).json({ message: err.message })
    }
    res.json({ updated: true, questionCount: questions.length })
  })

  router.put("/v2/exams/:examId/assignments", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(req.params.examId)
    if (!exam) return res.status(404).json({ message: "Examination not found." })
    if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }

    let targetIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds.map(String) : []
    if (targetIds.length === 0 && (req.body?.assignAllActive || req.body?.departmentId || req.body?.semester || req.body?.section)) {
      let sql = "SELECT id FROM users WHERE role = 'student' AND status = 'active' AND deleted_at IS NULL"
      const params = []
      if (req.body.departmentId) {
        sql += " AND department_id = ?"
        params.push(String(req.body.departmentId))
      }
      if (req.body.semester) {
        sql += " AND semester = ?"
        params.push(String(req.body.semester))
      }
      if (req.body.section) {
        sql += " AND section = ?"
        params.push(String(req.body.section))
      }
      targetIds = db.prepare(sql).all(...params).map((r) => r.id)
    }

    const uniqueIds = [...new Set(targetIds)]
    const activeIds = uniqueIds.filter((sid) => {
      const u = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'student' AND status = 'active' AND deleted_at IS NULL").get(sid)
      return Boolean(u)
    })

    const now = new Date().toISOString()
    db.exec("BEGIN TRANSACTION;")
    try {
      db.prepare("DELETE FROM exam_assignments WHERE exam_id = ?").run(exam.id)
      const ins = db.prepare(
        "INSERT INTO exam_assignments (id, exam_id, student_id, department_id, assigned_by, assigned_at) VALUES (?, ?, ?, NULL, ?, ?)"
      )
      for (const sid of activeIds) {
        ins.run(`assign_${crypto.randomUUID().slice(0, 8)}`, exam.id, sid, req.user.id, now)
      }
      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      return res.status(500).json({ message: err.message })
    }
    res.json({ updated: true, assignedCount: activeIds.length })
  })

  router.post("/v2/exams/:examId/duplicate", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const exam = db.prepare("SELECT * FROM exams WHERE id = ?").get(req.params.examId)
    if (!exam) return res.status(404).json({ message: "Examination not found." })
    if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
      return res.status(403).json({ message: "Access denied." })
    }
    const newId = `exam_${crypto.randomUUID().slice(0, 8)}`
    const now = new Date().toISOString()
    const questions = db.prepare("SELECT * FROM questions WHERE exam_id = ?").all(exam.id)
    db.exec("BEGIN TRANSACTION;")
    try {
      db.prepare(
        `INSERT INTO exams (id, title, description, duration_minutes, type, status, is_published, created_by, department_id, subject_id, instructions, passing_marks, max_attempts, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'draft', 0, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(newId, `${exam.title} (Copy)`, exam.description, exam.duration_minutes, exam.type, req.user.id, exam.department_id, exam.subject_id, exam.instructions, exam.passing_marks, exam.max_attempts, now, now)
      const insQ = db.prepare(
        "INSERT INTO questions (id, exam_id, question_text, options_json, correct_answer, marks, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      )
      for (const q of questions) {
        insQ.run(`q_${crypto.randomUUID().slice(0, 8)}`, newId, q.question_text, q.options_json, q.correct_answer, q.marks, req.user.id, now)
      }
      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      return res.status(500).json({ message: err.message })
    }
    res.status(201).json({ duplicated: true, id: newId, title: `${exam.title} (Copy)` })
  })

  // =========================================================
  // BULK QUESTION PAPER VALIDATION
  // =========================================================
  router.post("/v2/questions/bulk-validate", auth, authorizeRoles("faculty", "admin"), (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : []
    if (rows.length === 0) {
      return res.status(400).json({ message: "No question rows provided." })
    }

    const seenTexts = new Set()
    let validCount = 0
    let invalidCount = 0
    let duplicateCount = 0
    let totalMarks = 0

    const validated = rows.slice(0, 500).map((raw, idx) => {
      const questionText = String(raw.questionText || raw.Question || "").trim()
      const typeRaw = String(raw.questionType || raw["Question Type"] || "MCQ").trim().toUpperCase()
      const questionType = typeRaw === "TRUE_FALSE" || typeRaw === "TRUE/FALSE" ? "TRUE_FALSE" : "MCQ"
      const options =
        questionType === "TRUE_FALSE"
          ? ["True", "False"]
          : [raw.optionA, raw.optionB, raw.optionC, raw.optionD]
              .map((o) => String(o || "").trim())
              .filter(Boolean)
      const correctAnswer = String(raw.correctAnswer || raw["Correct Answer"] || "").trim()
      const marks = Number(raw.marks || raw.Marks || 1)
      const difficulty = ["easy", "medium", "hard"].includes(String(raw.difficulty || "").toLowerCase())
        ? String(raw.difficulty).toLowerCase()
        : "medium"
      const topic = String(raw.topic || raw.Topic || "").trim()

      const errors = []
      if (!questionText) errors.push("Missing Question text")
      if (questionType === "MCQ" && options.length < 2) errors.push("At least 2 options required for MCQ")
      if (!correctAnswer || !options.includes(correctAnswer)) {
        errors.push("Correct Answer must match one of the options")
      }
      if (!Number.isFinite(marks) || marks < 1) errors.push("Marks must be >= 1")

      let isDuplicate = false
      const norm = questionText.toLowerCase()
      if (norm && seenTexts.has(norm)) {
        isDuplicate = true
        errors.push("Duplicate question in file")
      }
      if (norm) seenTexts.add(norm)

      const valid = errors.length === 0
      if (valid) {
        validCount += 1
        totalMarks += marks
      } else if (isDuplicate) {
        duplicateCount += 1
      } else {
        invalidCount += 1
      }

      return {
        rowNumber: idx + 1,
        questionText,
        questionType,
        options,
        correctAnswer,
        marks: valid ? marks : 1,
        difficulty,
        topic,
        valid,
        isDuplicate,
        errors,
      }
    })

    res.json({ validCount, invalidCount, duplicateCount, totalMarks, rows: validated })
  })

  return router
}

module.exports = { createDay2Router }
