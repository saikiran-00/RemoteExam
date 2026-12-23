export function getDeviceCapabilities() {
  const nav = typeof navigator !== "undefined" ? navigator : null
  const perf = typeof performance !== "undefined" ? performance : null

  return {
    cpuCores: nav && typeof nav.hardwareConcurrency === "number" ? nav.hardwareConcurrency : "unavailable",
    deviceMemoryGb: nav && typeof nav.deviceMemory === "number" ? nav.deviceMemory : "unavailable",
    jsHeapUsedMb:
      perf && perf.memory && typeof perf.memory.usedJSHeapSize === "number"
        ? Math.round((perf.memory.usedJSHeapSize / (1024 * 1024)) * 100) / 100
        : "unavailable",
    online: nav ? Boolean(nav.onLine) : true,
  }
}

export function selectOperatingMode({
  online = true,
  avgLatencyMs = 0,
  cpuCores = "unavailable",
  deviceMemoryGb = "unavailable",
  currentMode = "STANDARD",
  healthyStreak = 0,
}) {
  if (!online) {
    return "OFFLINE_RECOVERY"
  }

  const constrainedHardware =
    (typeof cpuCores === "number" && cpuCores <= 2) ||
    (typeof deviceMemoryGb === "number" && deviceMemoryGb <= 2)
  const slowNetwork = typeof avgLatencyMs === "number" && avgLatencyMs > 600

  if (constrainedHardware || slowNetwork) {
    return "OPTIMIZED"
  }

  // Hysteresis: require 3 consecutive healthy samples before leaving OPTIMIZED
  if (currentMode === "OPTIMIZED" && healthyStreak < 3) {
    return "OPTIMIZED"
  }

  return "STANDARD"
}

const PRIORITY_RANK = { HIGH: 0, MEDIUM: 1, LOW: 2 }

export function prioritizeTasks(tasks) {
  return [...tasks].sort(
    (a, b) => (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2)
  )
}
