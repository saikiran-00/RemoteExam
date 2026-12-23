const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_day3_${Date.now()}.db`)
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

test("Day 2 & Day 3: Question Bank, Exam Wizard, Eligibility, Recovery, Negative Marking, Publication & Live Control", async () => {
  // 1. Admin creates faculty & second student
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "FAC_D3", name: "Prof. Day3", password: "Password123", role: "faculty" }),
  })
  await req("/api/admin/users", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ id: "STU_UNASSIGNED", name: "Unassigned", password: "Password123", role: "student" }),
  })

  // 2. Faculty creates questions in Question Bank
  const facLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "FAC_D3", password: "Password123" }),
  })
  const facToken = facLogin.data.token

  const q1 = await req("/api/question-bank", {
    method: "POST",
    headers: { Authorization: `Bearer ${facToken}` },
    body: JSON.stringify({
      questionText: "2 + 2 = ?",
      questionType: "MCQ",
      options: ["3", "4", "5"],
      correctAnswer: "4",
      marks: 4,
      difficulty: "easy",
    }),
  })
  assert.equal(q1.status, 201)

  const q2 = await req("/api/question-bank", {
    method: "POST",
    headers: { Authorization: `Bearer ${facToken}` },
    body: JSON.stringify({
      questionText: "Node.js is single-threaded event loop.",
      questionType: "TRUE_FALSE",
      correctAnswer: "True",
      marks: 4,
      difficulty: "easy",
    }),
  })
  assert.equal(q2.status, 201)

  // 3. Faculty creates & publishes exam assigned ONLY to STUDENT001 with accessCode & negativeMarking
  const examRes = await req("/api/v2/exams", {
    method: "POST",
    headers: { Authorization: `Bearer ${facToken}` },
    body: JSON.stringify({
      title: "Day 3 Verified Exam",
      durationMinutes: 30,
      passingMarks: 2,
      accessCode: "SEC123",
      maxAttempts: 1,
      randomizeQuestions: true,
      shuffleOptions: true,
      negativeMarking: 1,
      isPublished: true,
      questions: [q1.data.question, q2.data.question],
      studentIds: ["STUDENT001"],
    }),
  })
  assert.equal(examRes.status, 201)
  const examId = examRes.data.exam.id

  // 4. Unassigned student is rejected (403)
  const unauthStu = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STU_UNASSIGNED", password: "Password123" }),
  })
  const deniedStart = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${unauthStu.data.token}` },
    body: JSON.stringify({ accessCode: "SEC123" }),
  })
  assert.equal(deniedStart.status, 403)

  // 5. Assigned student (STUDENT001) with wrong access code -> 403
  const stuLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "STUDENT001", password: "123456" }),
  })
  const stuToken = stuLogin.data.token

  const wrongCode = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ accessCode: "WRONG" }),
  })
  assert.equal(wrongCode.status, 403)

  // 6. Start with correct code -> 200, no correct_answer exposed
  const started = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ accessCode: "SEC123" }),
  })
  assert.equal(started.status, 200)
  assert.equal(started.data.questions.length, 2)
  assert.equal(started.data.questions[0].correctAnswer, undefined)
  const attemptId = started.data.attemptId

  // 7. Save 1 correct answer & 1 wrong answer (4 - 1 = 3 marks)
  const q1Loaded = started.data.questions.find((q) => q.questionText === "2 + 2 = ?")
  const q2Loaded = started.data.questions.find((q) => q.questionText.includes("Node.js"))

  const save1 = await req(`/api/v2/exams/${examId}/attempts/${attemptId}/answers`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ questionId: q1Loaded.id, selectedAnswer: "4" }),
  })
  assert.equal(save1.status, 200)

  const save2 = await req(`/api/v2/exams/${examId}/attempts/${attemptId}/answers`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ questionId: q2Loaded.id, selectedAnswer: "False" }),
  })
  assert.equal(save2.status, 200)

  // 8. Resume attempt (recovery) restores saved answers & same attemptId
  const resumed = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({}),
  })
  assert.equal(resumed.status, 200)
  assert.equal(resumed.data.attemptId, attemptId)
  assert.equal(resumed.data.savedAnswers[q1Loaded.id], "4")

  // 9. Faculty live monitoring sees the active attempt
  const live = await req(`/api/faculty/exams/${examId}/live`, {
    headers: { Authorization: `Bearer ${facToken}` },
  })
  assert.equal(live.status, 200)
  assert.equal(live.data.attempts.length, 1)
  assert.equal(live.data.attempts[0].answeredCount, 2)

  // 10. Submit exam & verify idempotency
  const sub1 = await req(`/api/v2/exams/${examId}/submit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ attemptId }),
  })
  assert.equal(sub1.status, 200)
  assert.equal(sub1.data.submitted, true)

  const sub2 = await req(`/api/v2/exams/${examId}/submit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ attemptId }),
  })
  assert.equal(sub2.status, 200)
  assert.equal(sub2.data.alreadySubmitted, true)

  // 11. Result is hidden from student until published
  const histBefore = await req("/api/student/history", {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  const myAttempt = histBefore.data.history.find((h) => h.attemptId === attemptId)
  assert.equal(myAttempt.published, false)
  assert.equal(myAttempt.result, null)

  // 12. Faculty publishes result -> student sees score = 3 (4 - 1 negative)
  const facResults = await req("/api/faculty/results", {
    headers: { Authorization: `Bearer ${facToken}` },
  })
  const resId = facResults.data.results.find((r) => r.attempt_id === attemptId).id
  await req(`/api/v2/results/${resId}/publish`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${facToken}` },
    body: JSON.stringify({ published: true }),
  })

  const histAfter = await req("/api/student/history", {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  const myPublished = histAfter.data.history.find((h) => h.attemptId === attemptId)
  assert.equal(myPublished.published, true)
  assert.equal(myPublished.result.score, 3)

  // 13. Unlimited retakes: even though maxAttempts=1 and 1 attempt is submitted, student can start a 2nd attempt
  const retake = await req(`/api/v2/exams/${examId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ accessCode: "SEC123" }),
  })
  assert.equal(retake.status, 200)
  assert.notEqual(retake.data.attemptId, attemptId)
})
