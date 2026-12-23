import test from "node:test"
import assert from "node:assert/strict"
import { getDeviceCapabilities, selectOperatingMode, prioritizeTasks } from "./resourceManager.js"

test("Phase 5.3: Operating modes, hysteresis, task prioritization, and unsupported metrics", () => {
  const caps = getDeviceCapabilities()
  assert.ok("cpuCores" in caps)
  assert.ok("deviceMemoryGb" in caps)

  assert.equal(selectOperatingMode({ online: false }), "OFFLINE_RECOVERY")
  assert.equal(selectOperatingMode({ online: true, avgLatencyMs: 850 }), "OPTIMIZED")
  assert.equal(selectOperatingMode({ online: true, cpuCores: 2, avgLatencyMs: 40 }), "OPTIMIZED")

  // Hysteresis keeps OPTIMIZED until 3 healthy samples
  assert.equal(
    selectOperatingMode({ online: true, avgLatencyMs: 40, currentMode: "OPTIMIZED", healthyStreak: 2 }),
    "OPTIMIZED"
  )
  assert.equal(
    selectOperatingMode({ online: true, avgLatencyMs: 40, currentMode: "OPTIMIZED", healthyStreak: 3 }),
    "STANDARD"
  )

  const ordered = prioritizeTasks([
    { id: "dash", priority: "LOW" },
    { id: "sync", priority: "MEDIUM" },
    { id: "timer", priority: "HIGH" },
  ])
  assert.deepEqual(ordered.map((t) => t.id), ["timer", "sync", "dash"])
})
