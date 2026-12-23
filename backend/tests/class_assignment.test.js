const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_assign_${Date.now()}.db`)
process.env.DB_PATH = TEST_DB_PATH

const { migrateJsonToSqlite } = require("../src/database/migrateFromJson")
const { app, sqliteDb } = require("../src/server")

let server
let baseUrl

test.before(async () => {
  const jsonPath = path.join(__dirname, "..", "data", "database.json")
  migrateJsonToSqlite(jsonPath, TEST_DB_PATH)
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })
})

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  sqliteDb.close()
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH)
})

async function req(urlPath, options = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

test("Phase 1.4: Class-wise assignment, inactive exclusion, and access control", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  const dept = await req("/api/admin/departments", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: "Electronics", code: "ECE" }),
  })
  const deptId = dept.data.department.id

  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "ECE_ACTIVE", name: "Active ECE", password: "Password123", role: "student", departmentId: deptId }),
  })
  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "ECE_INACTIVE", name: "Inactive ECE", password: "Password123", role: "student", departmentId: deptId }),
  })
  await req("/api/admin/users/ECE_INACTIVE/status", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ status: "inactive" }),
  })

  const examRes = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      title: "ECE Class Exam",
      durationMinutes: 45,
      isPublished: true,
      questions: [{ questionText: "Q1?", options: ["A", "B"], correctAnswer: "A", marks: 1 }],
    }),
  })
  const examId = examRes.data.exam.id

  // Assign by departmentId -> only active ECE student is assigned
  const assign = await req(`/api/v2/exams/${examId}/assignments`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ departmentId: deptId }),
  })
  assert.equal(assign.status, 200)
  assert.equal(assign.data.assignedCount, 1)

  // Unassigned STUDENT001 cannot start -> 403
  const stuLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STUDENT001", password: "123456" }),
  })
  const denied = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuLogin.data.token}` },
    body: JSON.stringify({}),
  })
  assert.equal(denied.status, 403)
})
