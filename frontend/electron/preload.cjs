const {
  contextBridge,
  ipcRenderer
} = require("electron")

// ============================================================
// EVENT CHANNELS
// ============================================================

const FOCUS_LOST_CHANNELS = [
  "remote-exam-focus-lost",
  "exam:focusLost",
  "exam:focus-lost"
]

const FOCUS_RESTORED_CHANNELS = [
  "remote-exam-focus-restored",
  "exam:focusRestored",
  "exam:focus-restored"
]

// ============================================================
// CREATE MULTI-CHANNEL LISTENER
// ============================================================

function createFocusListener(
  channels,
  callback
) {
  if (typeof callback !== "function") {
    return () => {}
  }

  let fired = false

  const handlers = channels.map(
    (channel) => {
      const handler = () => {
        // Prevent duplicate notifications because
        // main.cjs intentionally sends compatibility
        // events on multiple channels.

        if (fired) {
          return
        }

        fired = true

        callback()

        // Allow another focus event after a short delay.
        setTimeout(() => {
          fired = false
        }, 100)
      }

      ipcRenderer.on(
        channel,
        handler
      )

      return {
        channel,
        handler
      }
    }
  )

  return () => {
    handlers.forEach(
      ({
        channel,
        handler
      }) => {
        ipcRenderer.removeListener(
          channel,
          handler
        )
      }
    )
  }
}

// ============================================================
// EXPOSE REMOTE EXAM API
// ============================================================

contextBridge.exposeInMainWorld(
  "remoteExam",
  {
    version: "3.0.0",

    // ========================================================
    // FOCUS LOST
    // ========================================================

    onFocusLost(callback) {
      return createFocusListener(
        FOCUS_LOST_CHANNELS,
        callback
      )
    },

    // ========================================================
    // FOCUS RESTORED
    // ========================================================

    onFocusRestored(callback) {
      return createFocusListener(
        FOCUS_RESTORED_CHANNELS,
        callback
      )
    },

    // ========================================================
    // RESTORE FOCUS
    // ========================================================

    restoreFocus() {
      return ipcRenderer.invoke(
        "exam:restoreFocus"
      )
    },

    // ========================================================
    // ENTER FULLSCREEN
    // ========================================================

    enterFullscreen() {
      return ipcRenderer.invoke(
        "exam:enterFullscreen"
      )
    },

    // ========================================================
    // EXIT FULLSCREEN
    // ========================================================

    exitFullscreen() {
      return ipcRenderer.invoke(
        "exam:exitFullscreen"
      )
    }
  }
)