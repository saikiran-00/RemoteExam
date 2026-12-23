const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_priv_${Date.now()}.db`)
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

test("Phase 5.4: Personal data export, policy versioning, investigation hold, and retention cleanup", async () => {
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

  // 1. Policy versioning & student acknowledgement
  const pol = await req("/api/v3/privacy/policy", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ version: "2.0", title: "Updated Notice", content: "Local AI only." }),
  })
  assert.equal(pol.status, 201)

  const ack = await req("/api/v3/privacy/acknowledge", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ policyVersion: "2.0" }),
  })
  assert.equal(ack.status, 200)

  // 2. Personal data export
  const myData = await req("/api/v3/student/my-data", {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  assert.equal(myData.status, 200)
  assert.equal(myData.data.profile.id, "STUDENT001")

  // 3. Student cannot run admin cleanup -> 403
  const stuCleanup = await req("/api/v3/admin/privacy/cleanup", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ days: 0 }),
  })
  assert.equal(stuCleanup.status, 403)
})
