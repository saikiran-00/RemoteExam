const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_isolation_${Date.now()}.db`)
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

test("Two-student isolation, independent login, and unlimited retakes", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  // Create Student A & Student B
  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "STU_A", name: "Student A", password: "PasswordA1", role: "student" }),
  })
  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "STU_B", name: "Student B", password: "PasswordB1", role: "student" }),
  })

  // Both students log in independently; wrong password rejected
  const badLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STU_A", password: "WrongPassword" }),
  })
  assert.equal(badLogin.status, 401)

  const loginA = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STU_A", password: "PasswordA1" }),
  })
  assert.equal(loginA.status, 200)
  const tokenA = loginA.data.token

  const loginB = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STU_B", password: "PasswordB1" }),
  })
  assert.equal(loginB.status, 200)
  const tokenB = loginB.data.token

  // Student A completes 2 attempts on CSE001
  const startA1 = await req("/api/v2/exams/CSE001/start", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({}),
  })
  assert.equal(startA1.status, 200)
  await req("/api/v2/exams/CSE001/submit", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ attemptId: startA1.data.attemptId }),
  })

  const startA2 = await req("/api/v2/exams/CSE001/start", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({}),
  })
  assert.equal(startA2.status, 200)
  assert.notEqual(startA2.data.attemptId, startA1.data.attemptId)

  // Student B has 0 inherited attempts and can start CSE001 independently
  const histB = await req("/api/student/history", {
    headers: { Authorization: `Bearer ${tokenB}` },
  })
  assert.equal(histB.status, 200)
  assert.equal(histB.data.history.length, 0)

  const startB1 = await req("/api/v2/exams/CSE001/start", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({}),
  })
  assert.equal(startB1.status, 200)
  assert.notEqual(startB1.data.attemptId, startA1.data.attemptId)
  assert.notEqual(startB1.data.attemptId, startA2.data.attemptId)
})
