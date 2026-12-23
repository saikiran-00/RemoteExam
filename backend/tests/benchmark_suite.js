const path = require("node:path")
const fs = require("node:fs")
const os = require("node:os")
const bcrypt = require("bcryptjs")

const TEST_DB_PATH = path.join(os.tmpdir(), `remoteexam_bench_${Date.now()}.db`)
process.env.DB_PATH = TEST_DB_PATH

const { migrateJsonToSqlite } = require("../src/database/migrateFromJson")
const { app, sqliteDb } = require("../src/server")

function percentile(sorted, p) {
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return Math.round(sorted[idx] * 100) / 100
}

async function runBenchmark() {
  const jsonPath = path.join(__dirname, "..", "data", "database.json")
  migrateJsonToSqlite(jsonPath, TEST_DB_PATH)

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s))
  })
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  // Seed 100 synthetic students + 1 exam
  const hash = bcrypt.hashSync("BenchPass1", 6)
  const now = new Date().toISOString()
  sqliteDb.exec("BEGIN TRANSACTION;")
  const insUser = sqliteDb.prepare(
    "INSERT OR IGNORE INTO users (id, name, password_hash, role, status, created_at, updated_at) VALUES (?, ?, ?, 'student', 'active', ?, ?)"
  )
  for (let i = 1; i <= 100; i++) {
    insUser.run(`BENCH_${i}`, `Bench Student ${i}`, hash, now, now)
  }
  sqliteDb.prepare(
    "INSERT OR IGNORE INTO exams (id, title, duration_minutes, status, is_published, attempt_policy, created_at, updated_at) VALUES ('BENCH_EXAM', 'Benchmark Exam', 60, 'published', 1, 'unlimited', ?, ?)"
  ).run(now, now)
  sqliteDb.prepare(
    "INSERT OR IGNORE INTO questions (id, exam_id, question_text, options_json, correct_answer, marks, created_at) VALUES ('BENCH_Q1', 'BENCH_EXAM', '1+1?', '[\"1\",\"2\"]', '2', 1, ?)"
  ).run(now)
  sqliteDb.exec("COMMIT;")

  const results = []
  for (const concurrency of [10, 25, 50, 100]) {
    const latencies = []
    let success = 0
    let failed = 0
    const tStart = performance.now()

    await Promise.all(
      Array.from({ length: concurrency }, async (_, idx) => {
        const sid = `BENCH_${idx + 1}`
        const t0 = performance.now()
        try {
          const loginRes = await fetch(`${baseUrl}/api/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ studentId: sid, password: "BenchPass1" }),
          }).then((r) => r.json())
          const h = { "Content-Type": "application/json", Authorization: `Bearer ${loginRes.token}` }
          const st = await fetch(`${baseUrl}/api/v2/exams/BENCH_EXAM/start`, { method: "POST", headers: h, body: "{}" }).then((r) => r.json())
          await fetch(`${baseUrl}/api/v2/exams/BENCH_EXAM/attempts/${st.attemptId}/answers`, {
            method: "PUT",
            headers: h,
            body: JSON.stringify({ questionId: "BENCH_Q1", selectedAnswer: "2", revision: 1 }),
          })
          await fetch(`${baseUrl}/api/v2/exams/BENCH_EXAM/submit`, {
            method: "POST",
            headers: h,
            body: JSON.stringify({ attemptId: st.attemptId }),
          })
          latencies.push(performance.now() - t0)
          success += 1
        } catch {
          failed += 1
        }
      })
    )

    const totalMs = Math.round((performance.now() - tStart) * 100) / 100
    latencies.sort((a, b) => a - b)
    const avgMs = latencies.length ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100 : 0
    results.push({
      concurrency,
      totalMs,
      avgMs,
      p95Ms: percentile(latencies, 95),
      p99Ms: percentile(latencies, 99),
      success,
      failed,
    })
  }

  const report = {
    generatedAt: new Date().toISOString(),
    environment: {
      platform: os.platform(),
      nodeVersion: process.version,
      cpuCores: os.cpus().length,
    },
    loadBenchmarks: results,
  }

  fs.writeFileSync(path.join(__dirname, "..", "..", "BENCHMARK_REPORT.json"), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))

  await new Promise((resolve) => server.close(resolve))
  sqliteDb.close()
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH)
}

runBenchmark()
