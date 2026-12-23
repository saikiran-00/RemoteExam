const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_rec_${Date.now()}.db`)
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

test("Phase 5.1: Idempotency, out-of-order revision rejection, and 10/50/100 batch sync benchmark", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  const questions = []
  for (let i = 1; i <= 100; i++) {
    questions.push({ questionText: `Q${i}`, options: ["A", "B"], correctAnswer: "A", marks: 1 })
  }
  const examRes = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ title: "Recovery Benchmark Exam", durationMinutes: 60, isPublished: true, questions }),
  })
  const examId = examRes.data.exam.id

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
  const qIds = started.data.questions.map((q) => q.id)

  // 1. Revision 2 saved -> duplicate operationId deduplicated -> stale revision 1 rejected
  const r2 = await req(`/api/v2/exams/${examId}/attempts/${attemptId}/answers`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ questionId: qIds[0], selectedAnswer: "A", revision: 2, operationId: "op_1" }),
  })
  assert.equal(r2.data.saved, true)

  const dup = await req(`/api/v2/exams/${examId}/attempts/${attemptId}/answers`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ questionId: qIds[0], selectedAnswer: "A", revision: 2, operationId: "op_1" }),
  })
  assert.equal(dup.data.deduplicated, true)

  const stale = await req(`/api/v2/exams/${examId}/attempts/${attemptId}/answers`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ questionId: qIds[0], selectedAnswer: "B", revision: 1, operationId: "op_0" }),
  })
  assert.equal(stale.data.stale, true)

  // 2. Benchmark batch sync for 10, 50, 100 pending answers
  for (const count of [10, 50, 100]) {
    const batch = qIds.slice(0, count).map((qid, idx) => ({
      questionId: qid,
      selectedAnswer: "A",
      revision: 3 + count,
      operationId: `batch_${count}_${idx}`,
    }))
    const t0 = performance.now()
    const syncRes = await req(`/api/v2/exams/${examId}/attempts/${attemptId}/sync-batch`, {
      method: "POST",
      headers: { Authorization: `Bearer ${stuToken}` },
      body: JSON.stringify({ answers: batch }),
    })
    const ms = Math.round((performance.now() - t0) * 100) / 100
    assert.equal(syncRes.status, 200)
    assert.equal(syncRes.data.syncedCount, count)
    console.log(`Benchmark sync-batch (${count} answers): ${ms} ms`)
  }
})
