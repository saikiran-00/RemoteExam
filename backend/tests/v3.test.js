const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_v3_${Date.now()}.db`)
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

test("RemoteExam 3.0: Announcements, Help Desk Tickets, and System Health/Backup", async () => {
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

  // 1. Admin creates announcement -> Student reads it
  const ann = await req("/api/v3/announcements", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ title: "Exam Schedule", body: "Midterms start Monday.", isPinned: true }),
  })
  assert.equal(ann.status, 201)

  const stuAnns = await req("/api/v3/announcements", {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  assert.equal(stuAnns.status, 200)
  assert.equal(stuAnns.data.announcements.length, 1)

  // 2. Student creates support ticket -> Admin replies & resolves
  const tkt = await req("/api/v3/tickets", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuToken}` },
    body: JSON.stringify({ category: "Camera", subject: "Webcam check", description: "Need help." }),
  })
  assert.equal(tkt.status, 201)

  const reply = await req(`/api/v3/tickets/${tkt.data.ticket.id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ status: "Resolved", adminReply: "Please allow camera in browser settings." }),
  })
  assert.equal(reply.status, 200)
  assert.equal(reply.data.status, "Resolved")

  // 3. System health & manual backup (admin only)
  const health = await req("/api/v3/system/health", {
    headers: { Authorization: `Bearer ${adminToken}` },
  })
  assert.equal(health.status, 200)
  assert.equal(health.data.status, "healthy")

  const stuHealth = await req("/api/v3/system/health", {
    headers: { Authorization: `Bearer ${stuToken}` },
  })
  assert.equal(stuHealth.status, 403)
})
