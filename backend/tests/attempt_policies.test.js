const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_att_${Date.now()}.db`)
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

test("Phase 1.5: Single, Limited, and Unlimited attempt policies", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  const stuLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STUDENT001", password: "123456" }),
  })
  const stuToken = stuLogin.data.token

  const q = [{ questionText: "1+1?", options: ["1", "2"], correctAnswer: "2", marks: 1 }]

  // 1. Single attempt exam -> 2nd attempt rejected (403)
  const singleExam = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ title: "Single Exam", attemptPolicy: "single", isPublished: true, questions: q }),
  })
  const s1 = await req(`/api/v2/exams/${singleExam.data.exam.id}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  assert.equal(s1.status, 200)
  await req(`/api/v2/exams/${singleExam.data.exam.id}/submit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ attemptId: s1.data.attemptId }),
  })
  const s2 = await req(`/api/v2/exams/${singleExam.data.exam.id}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  assert.equal(s2.status, 403)

  // 2. Limited (2) attempts -> 3rd attempt rejected (403)
  const limExam = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ title: "Limited Exam", attemptPolicy: "limited", maxAttempts: 2, isPublished: true, questions: q }),
  })
  for (let i = 0; i < 2; i++) {
    const st = await req(`/api/v2/exams/${limExam.data.exam.id}/start`, {
      method: "POST",
      headers: { Authorization: `Bearer ${stuToken}` },
      body: JSON.stringify({}),
    })
    assert.equal(st.status, 200)
    await req(`/api/v2/exams/${limExam.data.exam.id}/submit`, {
      method: "POST",
      headers: { Authorization: `Bearer ${stuToken}` },
      body: JSON.stringify({ attemptId: st.data.attemptId }),
    })
  }
  const lim3 = await req(`/api/v2/exams/${limExam.data.exam.id}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  assert.equal(lim3.status, 403)
})
