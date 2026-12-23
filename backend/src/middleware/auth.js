const jwt = require("jsonwebtoken")
const { JWT_SECRET } = require("../config/auth")

const loginAttempts = new Map()
const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 15

function loginRateLimiter(req, res, next) {
  const key = `${req.ip || "local"}:${String(req.body?.studentId || req.body?.userId || "").trim().toLowerCase()}`
  const now = Date.now()
  const entry = loginAttempts.get(key)

  if (!entry || now - entry.windowStart > WINDOW_MS) {
    loginAttempts.set(key, { count: 1, windowStart: now })
    return next()
  }

  if (entry.count >= MAX_ATTEMPTS) {
    return res.status(429).json({
      message: "Too many login attempts. Please try again later.",
    })
  }

  entry.count += 1
  return next()
}

function authenticate(db) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization || ""
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Authentication token required." })
    }

    const token = authHeader.slice(7).trim()
    if (!token) {
      return res.status(401).json({ message: "Authentication token required." })
    }

    try {
      const payload = jwt.verify(token, JWT_SECRET)
      const user = db
        .prepare(
          "SELECT id, name, email, role, department_id, subject_ids_json, status FROM users WHERE id = ?"
        )
        .get(String(payload.id || payload.studentId || ""))

      if (!user) {
        return res.status(401).json({ message: "User account not found." })
      }
      if (user.status !== "active") {
        return res.status(403).json({ message: "Account is deactivated." })
      }

      req.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        departmentId: user.department_id,
        subjectIds: JSON.parse(user.subject_ids_json || "[]"),
        status: user.status,
      }
      return next()
    } catch {
      return res.status(401).json({ message: "Invalid or expired token." })
    }
  }
}

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: "Access denied. Insufficient role permissions.",
      })
    }
    return next()
  }
}

module.exports = {
  loginRateLimiter,
  authenticate,
  authorizeRoles,
}
