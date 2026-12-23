const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_bq_${Date.now()}.db`)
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

test("Phase 1.3: Bulk validate 100 questions, row-level errors, and exam creation", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  const rows = []
  for (let i = 1; i <= 100; i++) {
    rows.push({
      questionText: `Sample Question ${i}?`,
      questionType: i % 2 === 0 ? "TRUE_FALSE" : "MCQ",
      optionA: "A",
      optionB: "B",
      optionC: "C",
      optionD: "D",
      correctAnswer: i % 2 === 0 ? "True" : "A",
      marks: 2,
      difficulty: "medium",
      topic: "General",
    })
  }
  // 1 duplicate + 1 invalid answer
  rows.push({ ...rows[0] })
  rows.push({
    questionText: "Invalid Answer Q",
    questionType: "MCQ",
    optionA: "X",
    optionB: "Y",
    correctAnswer: "Z",
    marks: 1,
  })

  const val = await req("/api/v2/questions/bulk-validate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ rows }),
  })
  assert.equal(val.status, 200)
  assert.equal(val.data.validCount, 100)
  assert.equal(val.data.duplicateCount, 1)
  assert.equal(val.data.invalidCount, 1)
  assert.equal(val.data.totalMarks, 200)

  const badRow = val.data.rows.find((r) => r.rowNumber === 102)
  assert.ok(badRow.errors[0].includes("Correct Answer"))

  const validQuestions = val.data.rows.filter((r) => r.valid)
  const examRes = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      title: "100-Question Bulk Exam",
      durationMinutes: 90,
      isPublished: true,
      questions: validQuestions,
      studentIds: ["STUDENT001"],
    }),
  })
  assert.equal(examRes.status, 201)
})
