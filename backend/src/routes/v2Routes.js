const express = require("express")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const crypto = require("crypto")
const { authenticate, authorizeRoles, loginRateLimiter } = require("../middleware/auth")
const { ENABLE_DEMO_MODE, JWT_SECRET, JWT_EXPIRES_IN } = require("../config/auth")

function createV2Router(db) {
  const router = express.Router()
  const auth = authenticate(db)

  function logAudit(actorId, actorRole, action, targetType, targetId, details = {}) {
    try {
      db.prepare(
        `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `audit_${crypto.randomUUID()}`,
        actorId || null,
        actorRole || null,
        action,
        targetType || null,
        targetId || null,
        JSON.stringify(details),
        new Date().toISOString()
      )
    } catch (err) {
      console.error("Audit log error:", err.message)
    }
  }

  // =========================================================
  // AUTHENTICATION & SESSION
  // =========================================================
  router.post("/login", loginRateLimiter, (req, res) => {
    const id = String(req.body?.studentId || req.body?.userId || "").trim()
    const password = String(req.body?.password || "")

    if (!id || !password) {
      return res.status(400).json({ message: "User ID and password are required." })
    }

    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id)
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials." })
    }
    if (user.status !== "active") {
      return res.status(403).json({ message: "Account is deactivated. Contact administrator." })
    }

    const isBcrypt = /^\$2[aby]\$/.test(user.password_hash || "")
    const valid = isBcrypt
      ? bcrypt.compareSync(password, user.password_hash)
      : password === user.password_hash
    if (!valid) {
      return res.status(401).json({ message: "Invalid credentials." })
    }

    const token = jwt.sign(
      {
        id: user.id,
        studentId: user.id,
        name: user.name,
        role: user.role,
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    )

    logAudit(user.id, user.role, "LOGIN", "user", user.id)
    return res.json({
      token,
      student: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        departmentId: user.department_id,
        status: user.status,
      },
    })
  })

  router.get("/auth/me", auth, (req, res) => {
    res.json({ user: req.user })
  })

  router.get("/admin/account", auth, authorizeRoles("admin"), (req, res) => {
    const row = db
      .prepare("SELECT id, name, email, role, status, created_at, updated_at FROM users WHERE id = ?")
      .get(req.user.id)
    res.json({ account: row })
  })

  router.patch("/admin/account", auth, authorizeRoles("admin"), (req, res) => {
    const currentPassword = String(req.body?.currentPassword || "")
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id)
    if (!user) return res.status(404).json({ message: "Account not found." })
    const isBcrypt = /^\$2[aby]\$/.test(user.password_hash || "")
    const valid = isBcrypt ? bcrypt.compareSync(currentPassword, user.password_hash) : currentPassword === user.password_hash
    if (!valid) {
      return res.status(401).json({ message: "Current password is incorrect." })
    }
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : user.name
    const email = req.body?.email !== undefined ? (req.body.email ? String(req.body.email).trim() : null) : user.email
    let nextHash = user.password_hash
    if (req.body?.newPassword) {
      if (String(req.body.newPassword).length < 6) {
        return res.status(400).json({ message: "New password must be at least 6 characters." })
      }
      nextHash = bcrypt.hashSync(String(req.body.newPassword), 10)
    }
    const now = new Date().toISOString()
    db.prepare("UPDATE users SET name = ?, email = ?, password_hash = ?, updated_at = ? WHERE id = ?").run(
      name,
      email,
      nextHash,
      now,
      req.user.id
    )
    logAudit(req.user.id, req.user.role, "UPDATE_ADMIN_ACCOUNT", "user", req.user.id)
    res.json({ updated: true, account: { id: user.id, name, email, role: user.role, status: user.status } })
  })

  router.post("/auth/logout", auth, (req, res) => {
    logAudit(req.user.id, req.user.role, "LOGOUT", "user", req.user.id)
    res.json({ message: "Logged out successfully." })
  })

  router.get("/auth/demo-accounts", (req, res) => {
    if (!ENABLE_DEMO_MODE) {
      return res.status(403).json({
        message: "Demo mode is disabled.",
      })
    }
    return res.json({
      demoMode: true,
      note: "Synthetic local demo accounts only. Do not use in production.",
      accounts: [
        { role: "admin", idHint: "Admin account configured in local DB" },
        { role: "faculty", idHint: "Faculty account (if created by admin)" },
        { role: "student", idHint: "Student account configured in local DB" },
      ],
    })
  })

  // =========================================================
  // ADMIN: DEPARTMENTS & SUBJECTS
  // =========================================================
  router.get(
    "/admin/departments",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const rows = db
        .prepare("SELECT id, name, code, created_at FROM departments ORDER BY name ASC")
        .all()
      res.json({ departments: rows })
    }
  )

  router.post(
    "/admin/departments",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const name = String(req.body?.name || "").trim()
      const code = String(req.body?.code || "").trim().toUpperCase()
      if (!name || !code) {
        return res.status(400).json({ message: "Department name and code are required." })
      }
      const existing = db
        .prepare("SELECT id FROM departments WHERE code = ? OR name = ?")
        .get(code, name)
      if (existing) {
        return res.status(409).json({ message: "Department already exists." })
      }
      const id = `dept_${crypto.randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      db.prepare(
        "INSERT INTO departments (id, name, code, created_at) VALUES (?, ?, ?, ?)"
      ).run(id, name, code, now)
      logAudit(req.user.id, req.user.role, "CREATE_DEPARTMENT", "department", id, { name, code })
      res.status(201).json({ department: { id, name, code, created_at: now } })
    }
  )

  router.get(
    "/admin/subjects",
    auth,
    authorizeRoles("admin", "faculty"),
    (req, res) => {
      const rows = db
        .prepare(
          `SELECT s.id, s.name, s.code, s.department_id, d.name AS department_name, s.created_at
           FROM subjects s
           LEFT JOIN departments d ON d.id = s.department_id
           ORDER BY s.name ASC`
        )
        .all()
      res.json({ subjects: rows })
    }
  )

  router.post(
    "/admin/subjects",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const name = String(req.body?.name || "").trim()
      const code = String(req.body?.code || "").trim().toUpperCase()
      const departmentId = req.body?.departmentId ? String(req.body.departmentId).trim() : null
      if (!name || !code) {
        return res.status(400).json({ message: "Subject name and code are required." })
      }
      const existing = db.prepare("SELECT id FROM subjects WHERE code = ?").get(code)
      if (existing) {
        return res.status(409).json({ message: "Subject code already exists." })
      }
      const id = `subj_${crypto.randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      db.prepare(
        "INSERT INTO subjects (id, name, code, department_id, created_at) VALUES (?, ?, ?, ?, ?)"
      ).run(id, name, code, departmentId, now)
      logAudit(req.user.id, req.user.role, "CREATE_SUBJECT", "subject", id, { name, code, departmentId })
      res.status(201).json({ subject: { id, name, code, department_id: departmentId, created_at: now } })
    }
  )

  // =========================================================
  // ADMIN: USER MANAGEMENT (ADMIN, FACULTY, STUDENT)
  // =========================================================
  router.get(
    "/admin/users",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const search = String(req.query.search || "").trim().toLowerCase()
      const role = String(req.query.role || "").trim().toLowerCase()
      const status = String(req.query.status || "").trim().toLowerCase()
      const departmentId = String(req.query.departmentId || "").trim()

      let sql = `
        SELECT u.id, u.name, u.email, u.role, u.department_id, d.name AS department_name,
               u.subject_ids_json, u.status, u.created_at, u.updated_at
        FROM users u
        LEFT JOIN departments d ON d.id = u.department_id
        WHERE 1=1
      `
      const params = []

      if (role && ["admin", "faculty", "student"].includes(role)) {
        sql += " AND u.role = ?"
        params.push(role)
      }
      if (status && ["active", "inactive"].includes(status)) {
        sql += " AND u.status = ?"
        params.push(status)
      }
      if (departmentId) {
        sql += " AND u.department_id = ?"
        params.push(departmentId)
      }
      if (search) {
        sql += " AND (LOWER(u.id) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)"
        const like = `%${search}%`
        params.push(like, like, like)
      }

      sql += " ORDER BY u.created_at DESC"
      const rows = db.prepare(sql).all(...params).map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        departmentId: u.department_id,
        departmentName: u.department_name || null,
        subjectIds: JSON.parse(u.subject_ids_json || "[]"),
        status: u.status,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
      }))

      res.json({ users: rows })
    }
  )

  router.post(
    "/admin/users",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const id = String(req.body?.id || "").trim()
      const name = String(req.body?.name || "").trim()
      const email = req.body?.email ? String(req.body.email).trim() : null
      const password = String(req.body?.password || "")
      const role = String(req.body?.role || "student").trim().toLowerCase()
      const departmentId = req.body?.departmentId ? String(req.body.departmentId).trim() : null
      const subjectIds = Array.isArray(req.body?.subjectIds) ? req.body.subjectIds.map(String) : []

      if (!id || !name || !password) {
        return res.status(400).json({ message: "User ID, name, and password are required." })
      }
      if (password.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters." })
      }
      if (!["admin", "faculty", "student"].includes(role)) {
        return res.status(400).json({ message: "Invalid role. Must be admin, faculty, or student." })
      }

      const existing = db.prepare("SELECT id FROM users WHERE id = ?").get(id)
      if (existing) {
        return res.status(409).json({ message: "User ID already exists." })
      }

      const passwordHash = bcrypt.hashSync(password, 10)
      const now = new Date().toISOString()

      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, department_id, subject_ids_json, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
      ).run(id, name, email, passwordHash, role, departmentId, JSON.stringify(subjectIds), now, now)

      logAudit(req.user.id, req.user.role, "CREATE_USER", "user", id, { role, departmentId })
      res.status(201).json({
        user: {
          id,
          name,
          email,
          role,
          departmentId,
          subjectIds,
          status: "active",
          createdAt: now,
        },
      })
    }
  )

  router.patch(
    "/admin/users/:userId",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const userId = String(req.params.userId || "").trim()
      const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(userId)
      if (!existing) {
        return res.status(404).json({ message: "User not found." })
      }

      const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name
      const email = req.body?.email !== undefined ? (req.body.email ? String(req.body.email).trim() : null) : existing.email
      const role = req.body?.role !== undefined ? String(req.body.role).trim().toLowerCase() : existing.role
      const departmentId =
        req.body?.departmentId !== undefined
          ? (req.body.departmentId ? String(req.body.departmentId).trim() : null)
          : existing.department_id
      const subjectIdsJson =
        req.body?.subjectIds !== undefined && Array.isArray(req.body.subjectIds)
          ? JSON.stringify(req.body.subjectIds.map(String))
          : existing.subject_ids_json
      const status = req.body?.status !== undefined ? String(req.body.status).trim().toLowerCase() : existing.status

      if (!["admin", "faculty", "student"].includes(role)) {
        return res.status(400).json({ message: "Invalid role." })
      }
      if (!["active", "inactive"].includes(status)) {
        return res.status(400).json({ message: "Invalid status." })
      }

      const now = new Date().toISOString()
      db.prepare(
        `UPDATE users
         SET name = ?, email = ?, role = ?, department_id = ?, subject_ids_json = ?, status = ?, updated_at = ?
         WHERE id = ?`
      ).run(name, email, role, departmentId, subjectIdsJson, status, now, userId)

      logAudit(req.user.id, req.user.role, "UPDATE_USER", "user", userId, { role, status, departmentId })
      res.json({
        user: {
          id: userId,
          name,
          email,
          role,
          departmentId,
          subjectIds: JSON.parse(subjectIdsJson),
          status,
          updatedAt: now,
        },
      })
    }
  )

  router.patch(
    "/admin/users/:userId/status",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const userId = String(req.params.userId || "").trim()
      const status = String(req.body?.status || "").trim().toLowerCase()
      if (!["active", "inactive"].includes(status)) {
        return res.status(400).json({ message: "Status must be active or inactive." })
      }
      const existing = db.prepare("SELECT id FROM users WHERE id = ?").get(userId)
      if (!existing) {
        return res.status(404).json({ message: "User not found." })
      }
      const now = new Date().toISOString()
      db.prepare("UPDATE users SET status = ?, updated_at = ? WHERE id = ?").run(status, now, userId)
      logAudit(req.user.id, req.user.role, "UPDATE_USER_STATUS", "user", userId, { status })
      res.json({ id: userId, status, updatedAt: now })
    }
  )

  router.post(
    "/admin/users/:userId/reset-password",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const userId = String(req.params.userId || "").trim()
      const newPassword = String(req.body?.password || "")
      if (newPassword.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters." })
      }
      const existing = db.prepare("SELECT id FROM users WHERE id = ?").get(userId)
      if (!existing) {
        return res.status(404).json({ message: "User not found." })
      }
      const hash = bcrypt.hashSync(newPassword, 10)
      const now = new Date().toISOString()
      db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hash, now, userId)
      logAudit(req.user.id, req.user.role, "RESET_PASSWORD", "user", userId)
      res.json({ reset: true, id: userId })
    }
  )

  router.delete(
    "/admin/users/:userId",
    auth,
    authorizeRoles("admin"),
    (req, res) => {
      const userId = String(req.params.userId || "").trim()
      const existing = db.prepare("SELECT id FROM users WHERE id = ?").get(userId)
      if (!existing) {
        return res.status(404).json({ message: "User not found." })
      }
      const hasAttempts = db.prepare("SELECT id FROM exam_attempts WHERE student_id = ? LIMIT 1").get(userId)
      const now = new Date().toISOString()
      if (hasAttempts) {
        db.prepare("UPDATE users SET status = 'inactive', deleted_at = ?, updated_at = ? WHERE id = ?").run(now, now, userId)
        logAudit(req.user.id, req.user.role, "SOFT_DELETE_USER", "user", userId)
        return res.json({ deleted: true, softDeleted: true, id: userId })
      }
      db.prepare("DELETE FROM users WHERE id = ?").run(userId)
      logAudit(req.user.id, req.user.role, "DELETE_USER", "user", userId)
      res.json({ deleted: true, softDeleted: false, id: userId })
    }
  )

  // =========================================================
  // ADMIN: BULK STUDENT REGISTRATION & ACTIONS
  // =========================================================
  function validateBulkRows(rows) {
    const existingIds = new Set(db.prepare("SELECT id FROM users").all().map((u) => u.id))
    const depts = db.prepare("SELECT id, code, name FROM departments").all()
    const deptByCode = new Map(depts.map((d) => [d.code.toUpperCase(), d.id]))
    const deptById = new Set(depts.map((d) => d.id))
    const seenInBatch = new Set()

    let validCount = 0
    let invalidCount = 0
    let duplicateCount = 0

    const validated = rows.slice(0, 500).map((raw, idx) => {
      const id = String(raw.id || raw.studentId || "").trim()
      const name = String(raw.name || raw.fullName || "").trim()
      const email = raw.email ? String(raw.email).trim() : ""
      const deptRaw = String(raw.department || raw.departmentId || "").trim()
      const semester = String(raw.semester || "").trim()
      const section = String(raw.section || "").trim()
      const password = raw.password ? String(raw.password) : ""

      const errors = []
      if (!id) errors.push("Missing Student ID")
      if (!name) errors.push("Missing Full Name")
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Invalid email format")

      let resolvedDeptId = null
      if (deptRaw) {
        if (deptById.has(deptRaw)) resolvedDeptId = deptRaw
        else if (deptByCode.has(deptRaw.toUpperCase())) resolvedDeptId = deptByCode.get(deptRaw.toUpperCase())
        else errors.push(`Unknown department: ${deptRaw}`)
      }

      let isDuplicate = false
      if (id && (existingIds.has(id) || seenInBatch.has(id))) {
        isDuplicate = true
        errors.push("Duplicate Student ID")
      }
      if (id) seenInBatch.add(id)

      const valid = errors.length === 0
      if (valid) validCount += 1
      else if (isDuplicate) duplicateCount += 1
      else invalidCount += 1

      return {
        rowNumber: idx + 1,
        id,
        name,
        email: email || null,
        departmentId: resolvedDeptId,
        semester,
        section,
        password,
        valid,
        isDuplicate,
        errors,
      }
    })

    return { validCount, invalidCount, duplicateCount, rows: validated }
  }

  router.post("/admin/students/bulk-validate", auth, authorizeRoles("admin"), (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : []
    if (rows.length === 0) {
      return res.status(400).json({ message: "No student rows provided." })
    }
    res.json(validateBulkRows(rows))
  })

  router.post("/admin/students/bulk-import", auth, authorizeRoles("admin"), (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : []
    if (rows.length === 0) {
      return res.status(400).json({ message: "No student rows provided." })
    }
    const { rows: validated } = validateBulkRows(rows)
    const validRows = validated.filter((r) => r.valid)
    if (validRows.length === 0) {
      return res.status(400).json({ message: "No valid student records to import." })
    }

    const now = new Date().toISOString()
    const credentials = []
    const insert = db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, department_id, semester, section, subject_ids_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'student', ?, ?, ?, '[]', 'active', ?, ?)`
    )

    db.exec("BEGIN TRANSACTION;")
    try {
      for (const r of validRows) {
        const tempPass = r.password || `Tmp@${crypto.randomBytes(3).toString("hex")}`
        const hash = bcrypt.hashSync(tempPass, 10)
        insert.run(r.id, r.name, r.email, hash, r.departmentId, r.semester, r.section, now, now)
        credentials.push({ id: r.id, name: r.name, temporaryPassword: tempPass })
      }
      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      return res.status(500).json({ message: err.message })
    }

    logAudit(req.user.id, req.user.role, "BULK_IMPORT_STUDENTS", "user", null, { count: credentials.length })
    res.status(201).json({ importedCount: credentials.length, credentials })
  })

  router.post("/admin/students/bulk-deactivate", auth, authorizeRoles("admin"), (req, res) => {
    const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds.map(String) : []
    const now = new Date().toISOString()
    const upd = db.prepare("UPDATE users SET status = 'inactive', updated_at = ? WHERE id = ? AND role = 'student'")
    for (const sid of studentIds) {
      upd.run(now, sid)
    }
    logAudit(req.user.id, req.user.role, "BULK_DEACTIVATE_STUDENTS", "user", null, { count: studentIds.length })
    res.json({ deactivatedCount: studentIds.length })
  })

  router.get("/admin/profile-corrections", auth, authorizeRoles("admin"), (req, res) => {
    const rows = db
      .prepare(
        `SELECT pcr.*, u.name AS student_name FROM profile_correction_requests pcr
         INNER JOIN users u ON u.id = pcr.student_id ORDER BY pcr.created_at DESC`
      )
      .all()
    res.json({ requests: rows })
  })

  router.patch("/admin/profile-corrections/:id", auth, authorizeRoles("admin"), (req, res) => {
    const existing = db.prepare("SELECT * FROM profile_correction_requests WHERE id = ?").get(req.params.id)
    if (!existing) return res.status(404).json({ message: "Correction request not found." })
    const status = ["Approved", "Rejected"].includes(req.body?.status) ? req.body.status : null
    if (!status) return res.status(400).json({ message: "Status must be Approved or Rejected." })
    const adminReason = String(req.body?.adminReason || "").trim()
    const now = new Date().toISOString()

    db.exec("BEGIN TRANSACTION;")
    try {
      db.prepare(
        "UPDATE profile_correction_requests SET status = ?, admin_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?"
      ).run(status, adminReason, req.user.id, now, existing.id)
      if (status === "Approved") {
        const changes = JSON.parse(existing.requested_changes_json || "{}")
        const u = db.prepare("SELECT * FROM users WHERE id = ?").get(existing.student_id)
        if (u) {
          db.prepare(
            "UPDATE users SET name = ?, department_id = ?, semester = ?, section = ?, updated_at = ? WHERE id = ?"
          ).run(
            changes.name ? String(changes.name).trim() : u.name,
            changes.departmentId !== undefined ? changes.departmentId : u.department_id,
            changes.semester !== undefined ? String(changes.semester) : u.semester,
            changes.section !== undefined ? String(changes.section) : u.section,
            now,
            u.id
          )
        }
      }
      db.exec("COMMIT;")
    } catch (err) {
      db.exec("ROLLBACK;")
      return res.status(500).json({ message: err.message })
    }
    logAudit(req.user.id, req.user.role, "REVIEW_PROFILE_CORRECTION", "user", existing.student_id, { status, adminReason })
    res.json({ updated: true, id: existing.id, status })
  })

  // =========================================================
  // FACULTY: EXAMS & RESOURCE OWNERSHIP
  // =========================================================
  router.get(
    "/faculty/exams",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const rows =
        req.user.role === "admin"
          ? db.prepare("SELECT * FROM exams ORDER BY created_at DESC").all()
          : db.prepare("SELECT * FROM exams WHERE created_by = ? ORDER BY created_at DESC").all(req.user.id)
      res.json({ exams: rows })
    }
  )

  router.post(
    "/faculty/exams",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const title = String(req.body?.title || "").trim()
      const description = String(req.body?.description || "").trim()
      const durationMinutes = Number(req.body?.durationMinutes) || 60
      const type = String(req.body?.type || "MCQ").trim()
      if (!title) {
        return res.status(400).json({ message: "Exam title is required." })
      }
      const id = `exam_${crypto.randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      db.prepare(
        `INSERT INTO exams (id, title, description, duration_minutes, type, status, is_published, created_by, department_id, subject_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'active', 0, ?, ?, ?, ?, ?)`
      ).run(
        id,
        title,
        description,
        durationMinutes,
        type,
        req.user.id,
        req.body?.departmentId || req.user.departmentId || null,
        req.body?.subjectId || null,
        now,
        now
      )
      logAudit(req.user.id, req.user.role, "CREATE_EXAM", "exam", id, { title })
      res.status(201).json({
        exam: {
          id,
          title,
          description,
          duration_minutes: durationMinutes,
          type,
          status: "active",
          is_published: 0,
          created_by: req.user.id,
          created_at: now,
        },
      })
    }
  )

  router.get(
    "/faculty/exams/:examId/attempts",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const examId = String(req.params.examId || "").trim()
      const exam = db.prepare("SELECT id, created_by FROM exams WHERE id = ?").get(examId)
      if (!exam) {
        return res.status(404).json({ message: "Exam not found." })
      }
      if (req.user.role === "faculty" && exam.created_by !== req.user.id) {
        return res.status(403).json({
          message: "Access denied. You do not own this examination.",
        })
      }
      const attempts = db
        .prepare("SELECT * FROM exam_attempts WHERE exam_id = ? ORDER BY started_at DESC")
        .all(examId)
      res.json({ attempts })
    }
  )

  router.get(
    "/faculty/results",
    auth,
    authorizeRoles("faculty", "admin"),
    (req, res) => {
      const rows =
        req.user.role === "admin"
          ? db.prepare("SELECT * FROM results ORDER BY submitted_at DESC").all()
          : db
              .prepare(
                `SELECT r.* FROM results r
                 INNER JOIN exams e ON e.id = r.exam_id
                 WHERE e.created_by = ?
                 ORDER BY r.submitted_at DESC`
              )
              .all(req.user.id)
      res.json({ results: rows })
    }
  )

  return router
}

module.exports = { createV2Router }
