const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_day4_${Date.now()}.db`)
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

test("Day 4: Liveness challenge, replay prevention, proctoring deduplication & faculty authorization", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "FAC_D4", name: "Prof. D4", password: "Password123", role: "faculty" }),
  })

  const facLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "FAC_D4", password: "Password123" }),
  })
  const facToken = facLogin.data.token

  const examRes = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${facToken}` },
    body: JSON.stringify({
      title: "Day 4 AI Exam",
      durationMinutes: 30,
      isPublished: true,
      questions: [{ questionText: "1+1?", options: ["1", "2"], correctAnswer: "2", marks: 1 }],
    }),
  })
  const examId = examRes.data.exam.id

  const stuLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STUDENT001", password: "123456" }),
  })
  const stuToken = stuLogin.data.token

  // 1. Create randomized liveness challenge
  const chal = await req("/api/v2/liveness/challenge", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ examId, count: 3 }),
  })
  assert.equal(chal.status, 201)
  assert.equal(chal.data.challenges.length, 3)

  // 2. Verify challenge with matching sequence
  const verify1 = await req(`/api/v2/liveness/challenge/${chal.data.challengeId}/verify`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ completedSteps: chal.data.challenges }),
  })
  assert.equal(verify1.status, 200)
  assert.equal(verify1.data.verified, true)

  // 3. Replay prevention -> 409
  const replay = await req(`/api/v2/liveness/challenge/${chal.data.challengeId}/verify`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ completedSteps: chal.data.challenges }),
  })
  assert.equal(replay.status, 409)

  // 4. Start exam & log proctoring event + deduplication
  const started = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  const attemptId = started.data.attemptId

  const ev1 = await req("/api/v2/proctoring/events", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ examId, attemptId, eventType: "FACE_ABSENT", durationMs: 2500 }),
  })
  assert.equal(ev1.status, 201)
  assert.equal(ev1.data.recorded, true)

  const ev2 = await req("/api/v2/proctoring/events", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ examId, attemptId, eventType: "FACE_ABSENT", durationMs: 2500 }),
  })
  assert.equal(ev2.status, 200)
  assert.equal(ev2.data.deduplicated, true)

  // 5. Faculty proctoring summary
  const proc = await req(`/api/faculty/exams/${examId}/proctoring`, {
    headers: { Authorization: `Bearer ${facToken}` },
  })
  assert.equal(proc.status, 200)
  assert.equal(proc.data.students.length, 1)
  assert.equal(proc.data.students[0].reviewIndicator, "Review recommended")

  // 6. Student cannot access faculty proctoring summary -> 403
  const stuProc = await req(`/api/faculty/exams/${examId}/proctoring`, {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  assert.equal(stuProc.status, 403)
})
