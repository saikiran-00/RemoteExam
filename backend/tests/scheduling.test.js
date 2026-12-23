const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_sched_${Date.now()}.db`)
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

test("Phase 1.6: Future scheduling, expired window, and block_insufficient late-start policy", async () => {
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
  const now = Date.now()

  // 1. Future exam -> 403
  const futureExam = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      title: "Future Exam",
      startTime: new Date(now + 3600 * 1000).toISOString(),
      endTime: new Date(now + 7200 * 1000).toISOString(),
      isPublished: true,
      questions: q,
    }),
  })
  const fStart = await req(`/api/v2/exams/${futureExam.data.exam.id}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  assert.equal(fStart.status, 403)

  // 2. Expired exam -> 403
  const expiredExam = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      title: "Expired Exam",
      startTime: new Date(now - 7200 * 1000).toISOString(),
      endTime: new Date(now - 3600 * 1000).toISOString(),
      isPublished: true,
      questions: q,
    }),
  })
  const eStart = await req(`/api/v2/exams/${expiredExam.data.exam.id}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  assert.equal(eStart.status, 403)

  // 3. block_insufficient: 60-min exam with only 10 mins left -> 403
  const shortExam = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      title: "Short Window Exam",
      durationMinutes: 60,
      lateStartPolicy: "block_insufficient",
      startTime: new Date(now - 1000 * 60).toISOString(),
      endTime: new Date(now + 10 * 60 * 1000).toISOString(),
      isPublished: true,
      questions: q,
    }),
  })
  const sStart = await req(`/api/v2/exams/${shortExam.data.exam.id}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  assert.equal(sStart.status, 403)
})
