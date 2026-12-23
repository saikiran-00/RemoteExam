const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_int_${Date.now()}.db`)
process.env.DB_PATH = TEST_DB_PATH

const { migrateJsonToSqlite } = require("../src/database/migrateFromJson")
const { groupConsecutiveEvents } = require("../src/utils/integrityEngine")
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

test("Phase 5.6: Event grouping, explainable structure, and integrity report", async () => {
  const t0 = Date.now()
  const grouped = groupConsecutiveEvents([
    { id: "e1", attempt_id: "a1", event_type: "FACE_ABSENT", details_json: "{}", created_at: new Date(t0).toISOString() },
    { id: "e2", attempt_id: "a1", event_type: "FACE_ABSENT", details_json: "{}", created_at: new Date(t0 + 4000).toISOString() },
    { id: "e3", attempt_id: "a1", event_type: "FOCUS_LOST", details_json: "{}", created_at: new Date(t0 + 6000).toISOString() },
  ])
  assert.equal(grouped.length, 2)
  assert.equal(grouped[0].occurrenceCount, 2)
  assert.ok(grouped[0].alternativeExplanations.length > 0)

  const stuLogin = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ studentId: "STUDENT001", password: "123456" }),
  }).then((r) => r.json())

  const fp = await fetch(`${baseUrl}/api/v3/admin/integrity/false-positives`, {
    headers: { Authorization: `Bearer ${stuLogin.token}` },
  })
  assert.equal(fp.status, 403)
})
