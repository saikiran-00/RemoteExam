const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_audit_${Date.now()}.db`)
process.env.DB_PATH = TEST_DB_PATH

const { openDatabase } = require("../src/database/sqlite")
const { appendChainedAudit, verifyAuditChain } = require("../src/utils/auditChain")

let db

test.before(() => {
  db = openDatabase(TEST_DB_PATH)
})

test.after(() => {
  db.close()
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH)
})

test("Phase 5.2: SHA-256 hash chain, tamper detection, and 100/1000/10000 verification benchmarks", () => {
  // Benchmark 100, 1000, 10000 records
  for (const target of [100, 1000, 10000]) {
    const current = db.prepare("SELECT COUNT(*) AS c FROM audit_logs").get().c
    for (let i = current; i < target; i++) {
      appendChainedAudit(db, {
        actorId: "ADMIN001",
        actorRole: "admin",
        action: "BENCHMARK_EVENT",
        targetType: "system",
        targetId: `item_${i}`,
      })
    }
    const res = verifyAuditChain(db)
    assert.equal(res.integrityStatus, "VALID")
    assert.equal(res.verifiedCount, target)
    console.log(`Benchmark verifyAuditChain (${target} records): ${res.durationMs} ms`)
  }

  // Tamper record #50 metadata -> verifyAuditChain detects TAMPERED at seq 50
  db.prepare("UPDATE audit_logs SET details_json = '{\"tampered\":true}' WHERE seq_num = 50").run()
  const tampered = verifyAuditChain(db)
  assert.equal(tampered.integrityStatus, "TAMPERED")
  assert.equal(tampered.firstInconsistentSeq, 50)
})
