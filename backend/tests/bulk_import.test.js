const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_bulk_${Date.now()}.db`)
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

test("Phase 1.2: Bulk validate, import 60 students, duplicate/invalid rejection, and login", async () => {
  const adminLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: "ADMIN001", password: "Admin@123" }),
  })
  const adminToken = adminLogin.data.token

  // Build 60 valid students + 1 duplicate + 1 missing name
  const rows = []
  for (let i = 1; i <= 60; i++) {
    rows.push({
      id: `BULK_${String(i).padStart(3, "0")}`,
      name: `Bulk Student ${i}`,
      email: `bulk${i}@example.com`,
      semester: "5",
      section: "A",
    })
  }
  rows.push({ id: "BULK_001", name: "Duplicate In Batch" })
  rows.push({ id: "BULK_BAD", name: "" })

  const val = await req("/api/admin/students/bulk-validate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ rows }),
  })
  assert.equal(val.status, 200)
  assert.equal(val.data.validCount, 60)
  assert.equal(val.data.duplicateCount, 1)
  assert.equal(val.data.invalidCount, 1)

  const imp = await req("/api/admin/students/bulk-import", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ rows }),
  })
  assert.equal(imp.status, 201)
  assert.equal(imp.data.importedCount, 60)
  assert.equal(imp.data.credentials.length, 60)

  // Verify imported student can log in immediately
  const firstCred = imp.data.credentials[0]
  const stuLogin = await req("/api/login", {
    method: "POST",
    body: JSON.stringify({ studentId: firstCred.id, password: firstCred.temporaryPassword }),
  })
  assert.equal(stuLogin.status, 200)

  // Unauthorized student cannot call bulk-import -> 403
  const unauth = await req("/api/admin/students/bulk-import", {
    method: "POST",
    headers: { Authorization: `Bearer ${stuLogin.data.token}` },
    body: JSON.stringify({ rows: [] }),
  })
  assert.equal(unauth.status, 403)
})
