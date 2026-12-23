const crypto = require("crypto")

const HASH_VERSION = "v1-sha256"

function computeRecordHash(fields) {
  const canonical = JSON.stringify([
    fields.seqNum,
    fields.id,
    fields.actorId || "",
    fields.actorRole || "",
    fields.action,
    fields.targetType || "",
    fields.targetId || "",
    fields.detailsJson,
    fields.createdAt,
    fields.prevHash,
    HASH_VERSION,
  ])
  return crypto.createHash("sha256").update(canonical).digest("hex")
}

function appendChainedAudit(db, { actorId, actorRole, action, targetType, targetId, details = {} }) {
  const id = `audit_${crypto.randomUUID()}`
  const createdAt = new Date().toISOString()
  const detailsJson = JSON.stringify(details)

  db.exec("BEGIN IMMEDIATE TRANSACTION;")
  try {
    const last = db
      .prepare("SELECT seq_num, record_hash FROM audit_logs WHERE seq_num IS NOT NULL ORDER BY seq_num DESC LIMIT 1")
      .get()
    const seqNum = last ? last.seq_num + 1 : 1
    const prevHash = last ? last.record_hash : "GENESIS"
    const recordHash = computeRecordHash({
      seqNum,
      id,
      actorId,
      actorRole,
      action,
      targetType,
      targetId,
      detailsJson,
      createdAt,
      prevHash,
    })

    db.prepare(
      `INSERT INTO audit_logs (id, seq_num, actor_id, actor_role, action, target_type, target_id, details_json, prev_hash, record_hash, hash_version, is_legacy, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(id, seqNum, actorId || null, actorRole || null, action, targetType || null, targetId || null, detailsJson, prevHash, recordHash, HASH_VERSION, createdAt)

    db.exec("COMMIT;")
    return { id, seqNum, prevHash, recordHash }
  } catch (err) {
    db.exec("ROLLBACK;")
    throw err
  }
}

function verifyAuditChain(db) {
  const t0 = performance.now()
  const legacyCount = db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE seq_num IS NULL").get().c
  const rows = db
    .prepare("SELECT * FROM audit_logs WHERE seq_num IS NOT NULL ORDER BY seq_num ASC")
    .all()

  let expectedSeq = 1
  let expectedPrev = "GENESIS"
  let verifiedCount = 0
  let firstInconsistentSeq = null

  for (const row of rows) {
    if (row.seq_num !== expectedSeq || row.prev_hash !== expectedPrev) {
      firstInconsistentSeq = row.seq_num
      break
    }
    const recomputed = computeRecordHash({
      seqNum: row.seq_num,
      id: row.id,
      actorId: row.actor_id,
      actorRole: row.actor_role,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      detailsJson: row.details_json,
      createdAt: row.created_at,
      prevHash: row.prev_hash,
    })
    if (recomputed !== row.record_hash) {
      firstInconsistentSeq = row.seq_num
      break
    }
    verifiedCount += 1
    expectedSeq += 1
    expectedPrev = row.record_hash
  }

  const durationMs = Math.round((performance.now() - t0) * 100) / 100
  return {
    integrityStatus: firstInconsistentSeq === null ? "VALID" : "TAMPERED",
    totalChainedRecords: rows.length,
    legacyRecords: legacyCount,
    verifiedCount,
    firstInconsistentSeq,
    durationMs,
    verifiedAt: new Date().toISOString(),
  }
}

module.exports = {
  appendChainedAudit,
  verifyAuditChain,
  computeRecordHash,
}
