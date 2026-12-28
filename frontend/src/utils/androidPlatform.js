export function isAndroidApp() {
  if (typeof window === "undefined") return false
  try {
    return window.Capacitor?.getPlatform?.() === "android"
  } catch {
    return false
  }
}

export function initAndroidClass() {
  if (typeof document !== "undefined" && isAndroidApp()) {
    document.documentElement.classList.add("re-android")
  }
}
