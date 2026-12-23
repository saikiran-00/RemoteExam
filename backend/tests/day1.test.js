const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_test_${Date.now()}.db`)
process.env.DB_PATH = TEST_DB_PATH

const { migrateJsonToSqlite } = require("../src/database/migrateFromJson")
const { app, sqliteDb } = require("../src/server")

let server
let baseUrl

test.before(async () => {
  const jsonPath = path.join(__dirname, "..", "data", "database.json")
  const summary = migrateJsonToSqlite(jsonPath, TEST_DB_PATH)
  assert.equal(summary.migrated.users, summary.source.students)
  assert.equal(summary.migrated.exams, summary.source.exams)
  assert.equal(summary.migrated.questions, summary.source.questions)

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address()
      baseUrl = `http://127.0.0.1:${addr.port}`
      resolve()
    })
  })
})

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve))
  }
  sqliteDb.close()
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH)
  }
})

async function request(urlPath, options = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

test("1. Health check & invalid login handling", async () => {
  const health = await request("/")
  assert.equal(health.status, 200)
  assert.equal(health.data.status, "OK")

  const badLogin = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "wrongpassword" }),
  })
  assert.equal(badLogin.status, 401)
})

test("2. Existing admin & student login + RBAC enforcement", async () => {
  const adminLogin = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  assert.equal(adminLogin.status, 200)
  assert.ok(adminLogin.data.token)
  assert.equal(adminLogin.data.student.role, "admin")

  const studentLogin = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STUDENT001", password: "123456" }),
  })
  assert.equal(studentLogin.status, 200)
  assert.ok(studentLogin.data.token)
  assert.equal(studentLogin.data.student.role, "student")

  // Unauthorized without token
  const unauth = await request("/api/admin/users")
  assert.equal(unauth.status, 401)

  // Student forbidden from admin & faculty routes
  const studentToAdmin = await request("/api/admin/users", {
    headers: { Authorization: `Bearer ${studentLogin.data.token}` },
  })
  assert.equal(studentToAdmin.status, 403)

  const studentToFaculty = await request("/api/faculty/exams", {
    headers: { Authorization: `Bearer ${studentLogin.data.token}` },
  })
  assert.equal(studentToFaculty.status, 403)

  // Existing student exams endpoint works
  const studentExams = await request("/api/exams", {
    headers: { Authorization: `Bearer ${studentLogin.data.token}` },
  })
  assert.equal(studentExams.status, 200)
})

test("3. Admin user management & faculty ownership isolation", async () => {
  const adminLogin = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  // Create department
  const dept = await request("/api/admin/departments", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: "Computer Science", code: "CSE" }),
  })
  assert.equal(dept.status, 201)

  // Create two faculty accounts
  const fac1 = await request("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      id: "FAC001",
      name: "Dr. Alice",
      password: "Password123",
      role: "faculty",
      departmentId: dept.data.department.id,
    }),
  })
  assert.equal(fac1.status, 201)

  const fac2 = await request("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      id: "FAC002",
      name: "Dr. Bob",
      password: "Password123",
      role: "faculty",
    }),
  })
  assert.equal(fac2.status, 201)

  // Search & filter users
  const searchFac = await request("/api/admin/users?role=faculty&search=Alice", {
    headers: { Authorization: `Bearer ${adminToken}` },
  })
  assert.equal(searchFac.status, 200)
  assert.equal(searchFac.data.users.length, 1)
  assert.equal(searchFac.data.users[0].id, "FAC001")

  // Faculty 1 logs in & creates an exam
  const fac1Login = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "FAC001", password: "Password123" }),
  })
  assert.equal(fac1Login.status, 200)
  const fac1Token = fac1Login.data.token

  const fac1Exam = await request("/api/faculty/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${fac1Token}` },
    body: JSON.stringify({ title: "OS Midterm", durationMinutes: 45 }),
  })
  assert.equal(fac1Exam.status, 201)

  // Faculty 2 logs in & tries to access Faculty 1's exam attempts -> 403
  const fac2Login = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "FAC002", password: "Password123" }),
  })
  const fac2Token = fac2Login.data.token

  const forbiddenAttempts = await request(
    `/api/faculty/exams/${fac1Exam.data.exam.id}/attempts`,
    { headers: { Authorization: `Bearer ${fac2Token}` } }
  )
  assert.equal(forbiddenAttempts.status, 403)

  // Admin deactivates FAC002 -> FAC002 token is rejected
  const deactivate = await request("/api/admin/users/FAC002/status", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ status: "inactive" }),
  })
  assert.equal(deactivate.status, 200)

  const deactivatedCheck = await request("/api/auth/me", {
    headers: { Authorization: `Bearer ${fac2Token}` },
  })
  assert.equal(deactivatedCheck.status, 403)
})
