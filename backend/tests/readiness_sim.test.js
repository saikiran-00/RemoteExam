const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_sim_${Date.now()}.db`)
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

test("Phase 5.5: Readiness scoring, mandatory check enforcement, practice isolation, and admin analytics", async () => {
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

  // 1. Failed mandatory camera check -> mandatoryPassed = false even if score = 70
  const failRep = await req("/api/v3/readiness/report", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({
      checks: { camera: "Failed", network: "Passed", aiModel: "Passed", microphone: "Passed", storage: "Passed" },
    }),
  })
  assert.equal(failRep.status, 201)
  assert.equal(failRep.data.readinessScore, 70)
  assert.equal(failRep.data.mandatoryPassed, false)
  assert.ok(failRep.data.recommendations.length > 0)

  // 2. Practice exam returns isolated sample questions
  const prac = await req("/api/v3/student/practice-exam", {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  assert.equal(prac.status, 200)
  assert.equal(prac.data.practiceOnly, true)
  assert.equal(prac.data.questions.length, 3)

  // 3. Admin views readiness analytics; student rejected (403)
  const stuAn = await req("/api/v3/admin/readiness-analytics", {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  assert.equal(stuAn.status, 403)

  const admAn = await req("/api/v3/admin/readiness-analytics", {
    headers: { Authorization: `Bearer ${adminToken}` },
  })
  assert.equal(admAn.status, 200)
  assert.equal(admAn.data.reports.length, 1)
})
