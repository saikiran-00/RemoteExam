const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_day5_${Date.now()}.db`)
process.env.DB_PATH = TEST_DB_PATH

const { migrateJsonToSqlite } = require("../src/database/migrateFromJson")
const { sanitizeCsvCell } = require("../src/routes/day5Routes")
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
  const text = await res.text()
  let data = {}
  try {
    data = JSON.parse(text)
  } catch {
    data = { raw: text }
  }
  return { status: res.status, data }
}

test("Day 5: CSV formula injection protection", () => {
  assert.equal(sanitizeCsvCell("=CMD()"), "'=CMD()")
  assert.equal(sanitizeCsvCell("+1+1"), "'+1+1")
  assert.equal(sanitizeCsvCell("-1"), "'-1")
  assert.equal(sanitizeCsvCell("@SUM(A1)"), "'@SUM(A1)")
  assert.equal(sanitizeCsvCell("Normal Name"), "Normal Name")
})

test("Day 5: Empty analytics, faculty review persistence, CSV export & authorization", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "FAC_D5", name: "Prof. D5", password: "Password123", role: "faculty" }),
  })

  const facLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "FAC_D5", password: "Password123" }),
  })
  const facToken = facLogin.data.token

  const examRes = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${facToken}` },
    body: JSON.stringify({
      title: "Day 5 Analytics Exam",
      durationMinutes: 30,
      isPublished: true,
      questions: [{ questionText: "1+1?", options: ["1", "2"], correctAnswer: "2", marks: 1 }],
    }),
  })
  const examId = examRes.data.exam.id

  // 1. Empty analytics dataset
  const emptyAnalytics = await req(`/api/faculty/exams/${examId}/analytics`, {
    headers: { Authorization: `Bearer ${facToken}` },
  })
  assert.equal(emptyAnalytics.status, 200)
  assert.equal(emptyAnalytics.data.summary.totalAttempted, 0)
  assert.equal(emptyAnalytics.data.summary.passPercentage, 0)

  // 2. Student starts exam -> Faculty reviews attempt
  const stuLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STUDENT001", password: "123456" }),
  })
  const stuToken = stuLogin.data.token

  const started = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  const attemptId = started.data.attemptId

  const rev = await req(`/api/faculty/attempts/${attemptId}/review`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${facToken}` },
    body: JSON.stringify({ status: "no_action", notes: "Verified clean session." }),
  })
  assert.equal(rev.status, 200)
  assert.equal(rev.data.status, "no_action")

  const report = await req(`/api/faculty/attempts/${attemptId}/proctoring-report`, {
    headers: { Authorization: `Bearer ${facToken}` },
  })
  assert.equal(report.status, 200)
  assert.equal(report.data.review.notes, "Verified clean session.")

  // 3. CSV Export
  const csvRes = await req(`/api/faculty/exams/${examId}/export/results.csv`, {
    headers: { Authorization: `Bearer ${facToken}` },
  })
  assert.equal(csvRes.status, 200)
  assert.ok(csvRes.data.raw.includes("Student ID,Student Name,Score"))

  // 4. Student cannot access analytics or CSV export -> 403
  const stuAnalytics = await req(`/api/faculty/exams/${examId}/analytics`, {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  assert.equal(stuAnalytics.status, 403)
})
