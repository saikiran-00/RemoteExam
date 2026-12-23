export function isElectron() {
  return typeof window !== "undefined" && Boolean(window.remoteExam)
}

export async function enterExamFullscreen() {
  if (isElectron() && typeof window.remoteExam.enterFullscreen === "function") {
    return window.remoteExam.enterFullscreen()
  }
  if (typeof document !== "undefined" && document.documentElement?.requestFullscreen) {
    try {
      await document.documentElement.requestFullscreen()
      return true
    } catch {
      return false
    }
  }
  return false
}

export async function exitExamFullscreen() {
  if (isElectron() && typeof window.remoteExam.exitFullscreen === "function") {
    return window.remoteExam.exitFullscreen()
  }
  if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
    try {
      await document.exitFullscreen()
      return true
    } catch {
      return false
    }
  }
  return false
}
