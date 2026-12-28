import { useCallback, useEffect, useRef, useState } from "react"
import DashboardLayout from "../../layouts/DashboardLayout"
import AcademicCalendar from "../../components/AcademicCalendar"
import DocumentWallet from "../../components/DocumentWallet"
import { API_BASE } from "../../config/api"
import { enterExamFullscreen, exitExamFullscreen } from "../../utils/platform"
import { useAudioMonitor } from "../../proctoring/useAudioMonitor"
import { computeHeadPoseMetrics } from "../../proctoring/livenessAlgorithms"
import { createProctoringVisionEngine, extractLandmarkFeatures } from "../../proctoring/faceLandmarkerEngine"
import { getDeviceCapabilities, selectOperatingMode } from "../../utils/resourceManager"

const CHALLENGE_LABELS = {
  BLINK: "👁️ Blink your eyes naturally",
  TURN_LEFT: "← Turn your head slightly left",
  TURN_RIGHT: "→ Turn your head slightly right",
  LOOK_UP: "↑ Look slightly upward",
  LOOK_DOWN: "↓ Look slightly downward",
}

const NAV_ITEMS = [
  { id: "home", label: "Home" },
  { id: "exams", label: "My Examinations" },
  { id: "calendar", label: "Academic Calendar" },
  { id: "results", label: "My Results" },
  { id: "communication", label: "Communication" },
  { id: "documents", label: "My Documents" },
  { id: "support", label: "Help & Support" },
  { id: "profile", label: "My Profile" },
]

export default function StudentPortal({ token, user, onLogout }) {
  const [activeTab, setActiveTab] = useState("home")
  const [error, setError] = useState("")
  const [info, setInfo] = useState("")
  const [exams, setExams] = useState([])
  const [history, setHistory] = useState([])
  const [profile, setProfile] = useState(null)
  const [examSearch, setExamSearch] = useState("")
  const [selectedScorecard, setSelectedScorecard] = useState(null)
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "" })
  const [editingProfile, setEditingProfile] = useState(false)
  const [profileForm, setProfileForm] = useState({ email: "", phone: "", currentPassword: "" })
  const [announcements, setAnnouncements] = useState([])
  const [tickets, setTickets] = useState([])
  const [ticketForm, setTicketForm] = useState({ category: "General", subject: "", description: "" })
  const [preferences, setPreferences] = useState({
    appearance: "system",
    textSize: "medium",
    reducedMotion: false,
    notificationsEnabled: true,
    showTimeline: true,
    showReminders: true,
  })
  const [feedbackForm, setFeedbackForm] = useState({ rating: 5, experience: "Good", usability: "Easy", technicalIssues: "None", comments: "" })
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false)

  // Pre-exam & Liveness state
  const [selectedExam, setSelectedExam] = useState(null)
  const [accessCode, setAccessCode] = useState("")
  const [instructionsAck, setInstructionsAck] = useState(false)
  const [livenessChallenge, setLivenessChallenge] = useState(null)
  const [livenessStepIdx, setLivenessStepIdx] = useState(0)
  const [livenessVerified, setLivenessVerified] = useState(false)
  const [livenessDebug, setLivenessDebug] = useState(null)
  const [readiness, setReadiness] = useState({
    network: "pending",
    latencyMs: null,
    camera: "pending",
    microphone: "pending",
    verified: false,
  })

  // Active Exam state
  const [attempt, setAttempt] = useState(null)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [currentIdx, setCurrentIdx] = useState(0)
  const [markedForReview, setMarkedForReview] = useState({})
  const [visitedQuestions, setVisitedQuestions] = useState({})
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false)
  const [remainingSec, setRemainingSec] = useState(0)
  const [saveStatus, setSaveStatus] = useState("saved")
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true))
  const [operatingMode, setOperatingMode] = useState("STANDARD")
  const pendingQueueRef = useRef({})
  const [faceCount, setFaceCount] = useState(0)
  const [cameraActive, setCameraActive] = useState(false)
  const [focusViolations, setFocusViolations] = useState(0)
  const [lightingStatus, setLightingStatus] = useState("Unavailable")
  const [proctorWarning, setProctorWarning] = useState("")

  const lastFocusEventRef = useRef(0)
  const lightCanvasRef = useRef(null)

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const detectorRef = useRef(null)
  const monitorTimerRef = useRef(null)

  const apiFetch = useCallback(
    async (path, options = {}) => {
      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options.headers || {}),
        },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`)
      return data
    },
    [token]
  )

  const loadDashboard = useCallback(async () => {
    setError("")
    try {
      const [exData, histData, profData, annData, tktData, prefData] = await Promise.all([
        apiFetch("/student/exams"),
        apiFetch("/student/history"),
        apiFetch("/student/profile"),
        apiFetch("/v3/announcements"),
        apiFetch("/v3/tickets"),
        apiFetch("/v3/student/preferences").catch(() => null),
      ])
      setExams(exData.exams || [])
      setHistory(histData.history || [])
      setProfile(profData.profile || null)
      setAnnouncements(annData.announcements || [])
      setTickets(tktData.tickets || [])
      if (prefData) setPreferences(prefData)
    } catch (err) {
      setError(err.message)
    }
  }, [apiFetch])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const stopCamera = useCallback(() => {
    if (monitorTimerRef.current) {
      clearInterval(monitorTimerRef.current)
      monitorTimerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [])

  useEffect(() => () => stopCamera(), [stopCamera])

  const logProctorEvent = useCallback(
    async (eventType, details = {}) => {
      if (!attempt) return
      try {
        await apiFetch("/v2/proctoring/events", {
          method: "POST",
          body: JSON.stringify({
            examId: attempt.examId,
            attemptId: attempt.attemptId,
            eventType,
            ...details,
          }),
        })
      } catch {
        // Non-blocking
      }
    },
    [apiFetch, attempt]
  )

  const { audioStatus } = useAudioMonitor({
    enabled: Boolean(attempt),
    onSustainedAudio: () => {
      logProctorEvent("AUDIO_ACTIVITY")
    },
  })

  // Re-attach active MediaStream whenever the <video> element remounts (e.g., entering exam)
  useEffect(() => {
    if (videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current
      }
      videoRef.current.play().catch(() => {})
      setCameraActive(true)
    }
  }, [attempt, selectedExam])

  const flushPendingAnswers = useCallback(async () => {
    if (!attempt) return
    const entries = Object.entries(pendingQueueRef.current)
    if (entries.length === 0) return
    setSaveStatus("saving")
    let allOk = true
    for (const [questionId, selectedAnswer] of entries) {
      try {
        await apiFetch(`/v2/exams/${attempt.examId}/attempts/${attempt.attemptId}/answers`, {
          method: "PUT",
          body: JSON.stringify({ questionId, selectedAnswer }),
        })
        delete pendingQueueRef.current[questionId]
      } catch {
        allOk = false
      }
    }
    try {
      localStorage.setItem(`re_pending_${user.id}_${attempt.attemptId}`, JSON.stringify(pendingQueueRef.current))
    } catch {
      // Ignore storage quota errors
    }
    setSaveStatus(allOk ? "saved" : "pending_sync")
  }, [apiFetch, attempt, user.id])

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true)
      flushPendingAnswers()
    }
    const onOffline = () => setIsOnline(false)
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    return () => {
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
    }
  }, [flushPendingAnswers])

  // Server-controlled countdown timer
  useEffect(() => {
    if (!attempt) return undefined
    const id = setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(id)
  }, [attempt])

  // Focus-loss monitoring during active exam (deduplicated within 1.5s)
  useEffect(() => {
    if (!attempt) return undefined
    const handleFocusLoss = () => {
      const now = Date.now()
      if (now - lastFocusEventRef.current < 1500) return
      lastFocusEventRef.current = now
      setFocusViolations((v) => v + 1)
      setProctorWarning("Window focus lost. This event has been recorded.")
      logProctorEvent("FOCUS_LOST")
    }
    const onVisibility = () => {
      if (document.hidden) handleFocusLoss()
    }
    window.addEventListener("blur", handleFocusLoss)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("blur", handleFocusLoss)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [attempt, logProctorEvent])

  async function initCameraAndDetector() {
    if (!streamRef.current) {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true })
      streamRef.current = stream
      setCameraActive(true)
    }
    if (videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      await videoRef.current.play().catch(() => {})
    }
    if (!detectorRef.current) {
      detectorRef.current = await createProctoringVisionEngine()
    }
  }

  async function runDeviceReadiness() {
    setError("")
    const next = { network: "checking", latencyMs: null, camera: "checking", microphone: "checking", verified: false }
    setReadiness(next)

    const t0 = performance.now()
    try {
      await apiFetch("/student/profile")
      next.network = "pass"
      next.latencyMs = Math.round(performance.now() - t0)
    } catch {
      next.network = "fail"
    }

    try {
      await initCameraAndDetector()
      next.camera = "pass"
    } catch {
      next.camera = "fail"
    }

    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      audioStream.getTracks().forEach((t) => t.stop())
      next.microphone = "pass"
    } catch {
      next.microphone = "fail"
    }

    if (next.network === "pass" && next.camera === "pass") {
      try {
        await apiFetch("/v2/readiness/verify", {
          method: "POST",
          body: JSON.stringify({ examId: selectedExam.id, cameraOk: true, networkOk: true }),
        })
        next.verified = true
      } catch {
        next.verified = false
      }
    }
    const caps = getDeviceCapabilities()
    const nextMode = selectOperatingMode({
      online: next.network === "pass",
      avgLatencyMs: next.latencyMs ?? 0,
      cpuCores: caps.cpuCores,
      deviceMemoryGb: caps.deviceMemoryGb,
      currentMode: operatingMode,
    })
    setOperatingMode(nextMode)
    setReadiness({ ...next })
  }

  async function startLivenessCheck() {
    setError("")
    try {
      await initCameraAndDetector()
      const chal = await apiFetch("/v2/liveness/challenge", {
        method: "POST",
        body: JSON.stringify({ examId: selectedExam.id, count: 3 }),
      })
      setLivenessChallenge(chal)
      setLivenessStepIdx(0)
      setLivenessVerified(false)

      let stepIdx = 0
      let consecutiveMatches = 0
      let waitingForNeutral = false
      let baseline = null
      const loop = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2 || !detectorRef.current) return
        const feat = extractLandmarkFeatures(detectorRef.current, videoRef.current, performance.now())
        if (feat.faceCount !== 1 || !feat.noseTip) {
          consecutiveMatches = 0
          return
        }
        const leftEyeCenter = feat.leftEye[0]
        const rightEyeCenter = feat.rightEye[0]
        const rawMetrics = computeHeadPoseMetrics({
          noseTip: feat.noseTip,
          leftEye: leftEyeCenter,
          rightEye: rightEyeCenter,
          forehead: feat.forehead,
          chin: feat.chin,
          mirrored: true,
        })
        if (!baseline) {
          baseline = { yaw: rawMetrics.yaw, pitch: rawMetrics.pitch }
        }
        const metrics = computeHeadPoseMetrics({
          noseTip: feat.noseTip,
          leftEye: leftEyeCenter,
          rightEye: rightEyeCenter,
          forehead: feat.forehead,
          chin: feat.chin,
          mirrored: true,
          baseline,
        })
        const pose = metrics.direction
        const target = chal.challenges[stepIdx]
        if (import.meta.env.DEV) {
          setLivenessDebug({
            requested: target,
            detected: pose,
            yaw: metrics.yaw,
            pitch: metrics.pitch,
            hold: consecutiveMatches,
            model: detectorRef.current.mode,
            blinkL: feat.blinkLeft !== null ? Math.round(feat.blinkLeft * 100) / 100 : "-",
            blinkR: feat.blinkRight !== null ? Math.round(feat.blinkRight * 100) / 100 : "-",
          })
        }

        if (waitingForNeutral) {
          if (pose === "FORWARD") {
            waitingForNeutral = false
            setProctorWarning("")
          } else {
            setProctorWarning("Please return your head to the center neutral position.")
          }
          return
        }

        const isWrongDirection =
          target !== "BLINK" && pose !== "FORWARD" && pose !== "UNKNOWN" && pose !== target

        if (isWrongDirection) {
          consecutiveMatches = 0
          setProctorWarning(`Wrong direction. ${CHALLENGE_LABELS[target] || target}`)
          return
        }

        const isBlinkDetected =
          feat.blinkLeft !== null && feat.blinkRight !== null
            ? feat.blinkLeft > 0.45 && feat.blinkRight > 0.45
            : true
        const matched = target === "BLINK" ? isBlinkDetected : pose === target
        if (matched) {
          setProctorWarning("")
          consecutiveMatches += 1
          if (consecutiveMatches >= 3) {
            consecutiveMatches = 0
            stepIdx += 1
            if (stepIdx < chal.challenges.length) {
              waitingForNeutral = true
              setLivenessStepIdx(stepIdx)
            } else {
              clearInterval(loop)
              try {
                await apiFetch(`/v2/liveness/challenge/${chal.challengeId}/verify`, {
                  method: "POST",
                  body: JSON.stringify({ completedSteps: chal.challenges }),
                })
                setLivenessVerified(true)
                setInfo("Automatic liveness verification completed.")
              } catch (err) {
                setError(err.message)
              }
            }
          }
        } else {
          consecutiveMatches = 0
        }
      }, 200)
    } catch (err) {
      setError(`Camera/Liveness setup failed: ${err.message}`)
    }
  }

  async function handleStartExam() {
    setError("")
    try {
      const res = await apiFetch(`/v2/exams/${selectedExam.id}/start`, {
        method: "POST",
        body: JSON.stringify({ accessCode }),
      })
      setAttempt({ attemptId: res.attemptId, examId: selectedExam.id, title: res.exam.title })
      setQuestions(res.questions || [])
      setAnswers(res.savedAnswers || {})
      setRemainingSec(res.remainingSeconds || 0)
      setCurrentIdx(0)
      await enterExamFullscreen()

      if (streamRef.current && detectorRef.current) {
        monitorTimerRef.current = setInterval(() => {
          if (!videoRef.current || videoRef.current.readyState < 2) {
            setLightingStatus("Unavailable")
            return
          }
          // Sample frame brightness
          try {
            if (!lightCanvasRef.current) {
              lightCanvasRef.current = document.createElement("canvas")
              lightCanvasRef.current.width = 64
              lightCanvasRef.current.height = 48
            }
            const ctx = lightCanvasRef.current.getContext("2d")
            ctx.drawImage(videoRef.current, 0, 0, 64, 48)
            const frame = ctx.getImageData(0, 0, 64, 48).data
            let totalLum = 0
            for (let i = 0; i < frame.length; i += 4) {
              totalLum += 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2]
            }
            const avgLum = totalLum / (frame.length / 4)
            setLightingStatus(avgLum < 55 ? "Low Light" : "Optimal")
          } catch {
            setLightingStatus("Unavailable")
          }

          const feat = extractLandmarkFeatures(detectorRef.current, videoRef.current, performance.now())
          const count = feat.faceCount || 0
          setFaceCount(count)
          if (count === 0) logProctorEvent("FACE_ABSENT")
          if (count > 1) logProctorEvent("MULTIPLE_FACES")
        }, 3000)
      }
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleSelectAnswer(questionId, option) {
    setAnswers((prev) => ({ ...prev, [questionId]: option }))
    setSaveStatus("saving")
    try {
      await apiFetch(`/v2/exams/${attempt.examId}/attempts/${attempt.attemptId}/answers`, {
        method: "PUT",
        body: JSON.stringify({ questionId, selectedAnswer: option }),
      })
      delete pendingQueueRef.current[questionId]
      setSaveStatus(Object.keys(pendingQueueRef.current).length > 0 ? "pending_sync" : "saved")
      setIsOnline(true)
    } catch {
      pendingQueueRef.current[questionId] = option
      try {
        localStorage.setItem(`re_pending_${user.id}_${attempt.attemptId}`, JSON.stringify(pendingQueueRef.current))
      } catch {
        // Ignore
      }
      setSaveStatus("pending_sync")
    }
  }

  async function handleSubmitExam() {
    if (!attempt) return
    setError("")
    await flushPendingAnswers()
    try {
      const res = await apiFetch(`/v2/exams/${attempt.examId}/submit`, {
        method: "POST",
        body: JSON.stringify({ attemptId: attempt.attemptId }),
      })
      try {
        localStorage.removeItem(`re_pending_${user.id}_${attempt.attemptId}`)
      } catch {
        // Ignore
      }
      pendingQueueRef.current = {}
      stopCamera()
      await exitExamFullscreen()
      setAttempt(null)
      setSelectedExam(null)
      setInfo(res.message || "Examination submitted.")
      loadDashboard()
    } catch (err) {
      setError(err.message)
    }
  }

  if (attempt) {
    const q = questions[currentIdx]
    const mins = Math.floor(remainingSec / 60)
    const secs = String(remainingSec % 60).padStart(2, "0")
    return (
      <div style={s.examShell}>
        <header style={s.examHeader}>
          <div>
            <strong>{attempt.title}</strong> • {user.name} ({user.id})
          </div>
          <div>
            Time Left: <strong>{mins}:{secs}</strong> • Save: <strong>{saveStatus}</strong> • Mode: <strong>{operatingMode}</strong> • Faces: <strong>{faceCount}</strong>
          </div>
        </header>
        {!isOnline && (
          <div style={s.alertError}>
            Connection lost. Answers are queued locally and will sync automatically when reconnected.
          </div>
        )}
        {proctorWarning && <div style={s.alertError}>{proctorWarning}</div>}
        {error && <div style={s.alertError}>{error}</div>}
        <div style={s.examBody}>
          <div style={s.questionCard}>
            {q ? (
              <>
                <h3>Question {currentIdx + 1} of {questions.length} ({q.marks} marks)</h3>
                <p style={{ fontSize: 16 }}>{q.questionText}</p>
                <div style={s.optionsList}>
                  {q.options.map((opt) => (
                    <label key={opt} style={s.optionItem}>
                      <input
                        type="radio"
                        name={q.id}
                        checked={answers[q.id] === opt}
                        onChange={() => handleSelectAnswer(q.id, opt)}
                      />{" "}
                      {opt}
                    </label>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() => handleSelectAnswer(q.id, "")}
                  >
                    Clear Response
                  </button>
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() =>
                      setMarkedForReview((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                    }
                  >
                    {markedForReview[q.id] ? "Remove Review Mark" : "Mark for Review"}
                  </button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap", marginTop: 16 }}>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button
                      type="button"
                      style={s.secondaryBtn}
                      disabled={currentIdx === 0}
                      onClick={() => {
                        const next = currentIdx - 1
                        setCurrentIdx(next)
                        if (questions[next]) setVisitedQuestions((v) => ({ ...v, [questions[next].id]: true }))
                      }}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      style={s.primaryBtn}
                      disabled={currentIdx >= questions.length - 1}
                      onClick={() => {
                        const next = currentIdx + 1
                        setCurrentIdx(next)
                        if (questions[next]) setVisitedQuestions((v) => ({ ...v, [questions[next].id]: true }))
                      }}
                    >
                      Save & Next
                    </button>
                  </div>
                  {currentIdx === questions.length - 1 && (
                    <button
                      type="button"
                      style={{ ...s.primaryBtn, backgroundColor: "#dc2626" }}
                      onClick={() => setShowSubmitConfirm(true)}
                    >
                      Submit Exam
                    </button>
                  )}
                </div>
                {showSubmitConfirm && (
                  <div style={{ marginTop: 16, padding: 16, background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 10 }}>
                    <h4 style={{ margin: "0 0 8px 0" }}>Confirm Examination Submission</h4>
                    <p style={{ fontSize: 13, margin: "0 0 12px 0" }}>
                      Total: <strong>{questions.length}</strong> • Answered: <strong>{Object.keys(answers).filter((k) => answers[k]).length}</strong> • Unanswered: <strong>{Math.max(0, questions.length - Object.keys(answers).filter((k) => answers[k]).length)}</strong> • Marked for Review: <strong>{Object.keys(markedForReview).filter((k) => markedForReview[k]).length}</strong>
                    </p>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button type="button" style={s.secondaryBtn} onClick={() => setShowSubmitConfirm(false)}>
                        Continue Examination
                      </button>
                      <button
                        type="button"
                        style={{ ...s.primaryBtn, backgroundColor: "#dc2626" }}
                        onClick={() => {
                          setShowSubmitConfirm(false)
                          handleSubmitExam()
                        }}
                      >
                        Confirm Submission
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p>No questions found.</p>
            )}
          </div>
          <div style={{ ...s.camCard, backgroundColor: "#060B18", color: "#f8fafc", border: "1px solid rgba(59,130,246,0.35)" }}>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ ...s.video, transform: "scaleX(-1)", border: "1px solid rgba(59,130,246,0.4)" }}
            />
            <div style={{ marginTop: 12, fontSize: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <div><strong>Camera Status:</strong> {cameraActive ? "Active" : "Unavailable"}</div>
              <div>
                <strong>Face Detection:</strong>{" "}
                {faceCount === 1 ? "Single Face" : faceCount === 0 ? "No Face" : `Multiple (${faceCount})`}
              </div>
              <div><strong>Focus Violations:</strong> {focusViolations}</div>
              <div>
                <strong>Lighting:</strong>{" "}
                <span style={{ color: lightingStatus === "Low Light" ? "#fbbf24" : "#93c5fd" }}>
                  {lightingStatus}
                </span>
              </div>
              <div><strong>Liveness:</strong> {livenessVerified ? "Verified" : "Not Verified"}</div>
              <div><strong>Audio Monitoring:</strong> {audioStatus}</div>
            </div>
            {lightingStatus === "Low Light" && (
              <div style={{ marginTop: 10, fontSize: 11, color: "#fde68a", background: "rgba(245,158,11,0.15)", padding: "6px 8px", borderRadius: 6 }}>
                Low lighting detected. Please improve room lighting for reliable face detection.
              </div>
            )}
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(148,163,184,0.2)" }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Question Palette</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6, maxHeight: 180, overflowY: "auto" }}>
                {questions.map((item, idx) => {
                  const isAns = Boolean(answers[item.id])
                  const isRev = Boolean(markedForReview[item.id])
                  const isVis = Boolean(visitedQuestions[item.id]) || idx === currentIdx
                  let bg = "#e2e8f0"
                  let fg = "#0f172a"
                  if (isRev) {
                    bg = "#7c3aed"
                    fg = "#ffffff"
                  } else if (isAns) {
                    bg = "#16a34a"
                    fg = "#ffffff"
                  } else if (isVis) {
                    bg = "#fee2e2"
                    fg = "#991b1b"
                  }
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(idx)
                        setVisitedQuestions((v) => ({ ...v, [item.id]: true }))
                      }}
                      style={{
                        padding: "6px 0",
                        borderRadius: 4,
                        border: idx === currentIdx ? "2px solid #3b82f6" : isRev && isAns ? "2px solid #16a34a" : "1px solid transparent",
                        backgroundColor: bg,
                        color: fg,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </div>
              <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 8 }}>
                Green: Answered • Purple: Review • Red: Unanswered • Grey: Not Visited
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <DashboardLayout
      title={NAV_ITEMS.find((n) => n.id === activeTab)?.label || "Student Portal"}
      user={user}
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onLogout={onLogout}
    >
      {error && <div style={s.alertError}>{error}</div>}
      {info && <div style={s.alertSuccess}>{info}</div>}

      {activeTab === "documents" && !selectedExam && <DocumentWallet token={token} role="student" />}
      {activeTab === "calendar" && !selectedExam && <AcademicCalendar token={token} role="student" />}
      {activeTab === "home" && !selectedExam && (() => {
        const completedAttempts = history.filter((h) => h.attemptStatus === "submitted" || h.attemptStatus === "terminated")
        const publishedResults = completedAttempts.filter((h) => h.published && h.result)
        const awaitingPub = completedAttempts.length - publishedResults.length
        const avgPct = publishedResults.length > 0
          ? `${Math.round(publishedResults.reduce((sum, h) => sum + (h.result.percentage || 0), 0) / publishedResults.length)}%`
          : "-"
        const nextExam = exams[0] || null
        const greetingHour = new Date().getHours()
        const greeting = greetingHour < 12 ? "Good morning" : greetingHour < 17 ? "Good afternoon" : "Good evening"

        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Personalized Header */}
            <div style={{ ...s.card, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ width: 52, height: 52, borderRadius: "50%", backgroundColor: "#0f2544", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 18 }}>
                  {(profile?.name || user.name || "S").slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h2 style={{ margin: "0 0 4px 0", color: "#0f2544", fontSize: 20 }}>{greeting}, {profile?.name || user.name}</h2>
                  <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                    {user.id} {profile?.department ? `• ${profile.department}` : ""} {profile?.semester ? `• Sem ${profile.semester}` : ""} {profile?.section ? `• Sec ${profile.section}` : ""}
                  </p>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" style={s.primaryBtn} onClick={() => setActiveTab("exams")}>My Examinations</button>
                <button type="button" style={s.secondaryBtn} onClick={() => setActiveTab("results")}>View Results</button>
              </div>
            </div>

            {/* KPI Summary */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
              <div style={s.card}><div style={{ fontSize: 24, fontWeight: 700, color: "#0f2544" }}>{exams.length}</div><div style={{ fontSize: 12, color: "#64748b" }}>Assigned Exams</div></div>
              <div style={s.card}><div style={{ fontSize: 24, fontWeight: 700, color: "#0f2544" }}>{completedAttempts.length}</div><div style={{ fontSize: 12, color: "#64748b" }}>Completed Exams</div></div>
              <div style={s.card}><div style={{ fontSize: 24, fontWeight: 700, color: "#d97706" }}>{awaitingPub}</div><div style={{ fontSize: 12, color: "#64748b" }}>Awaiting Publication</div></div>
              <div style={s.card}><div style={{ fontSize: 24, fontWeight: 700, color: "#15803d" }}>{avgPct}</div><div style={{ fontSize: 12, color: "#64748b" }}>Published Average</div></div>
            </div>

            {/* Next Scheduled Exam & Smart Reminders */}
            {preferences.showReminders && (
              <div style={s.card}>
                <h3 style={s.cardTitle}>Smart Reminders & Next Examination</h3>
                {nextExam ? (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, padding: 12, backgroundColor: "#f8fafc", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: "#0f2544" }}>{nextExam.title}</div>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                        Duration: {nextExam.durationMinutes} min • Max Marks: {nextExam.totalMarks} • Readiness: {readiness.verified ? "Verified" : "Pending Check"}
                      </div>
                    </div>
                    <button
                      type="button"
                      style={s.primaryBtn}
                      onClick={() => {
                        setSelectedExam(nextExam)
                        setInstructionsAck(false)
                        setLivenessChallenge(null)
                        setLivenessVerified(false)
                        setActiveTab("exams")
                      }}
                    >
                      {nextExam.activeAttemptId ? "Resume Examination" : "Prepare & Start"}
                    </button>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>No upcoming examinations scheduled at this time.</p>
                )}
                {announcements.slice(0, 2).map((a) => (
                  <div key={a.id} style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #e2e8f0", fontSize: 13 }}>
                    <strong style={{ color: "#1d4ed8" }}>Notice:</strong> {a.title}
                  </div>
                ))}
              </div>
            )}

            {/* Personal Activity Timeline */}
            {preferences.showTimeline && (
              <div style={s.card}>
                <h3 style={s.cardTitle}>Recent Activity Timeline</h3>
                {history.length === 0 && tickets.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>No recent activity recorded.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {history.slice(0, 4).map((h) => (
                      <div key={h.attemptId} style={{ fontSize: 13, paddingBottom: 8, borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                        <span>
                          <strong>{h.examTitle}</strong> — {h.published ? "Result Published" : h.attemptStatus === "submitted" ? "Submitted (Awaiting Publication)" : h.attemptStatus}
                        </span>
                        <span style={{ fontSize: 12, color: "#64748b" }}>{h.submittedAt ? new Date(h.submittedAt).toLocaleDateString() : "In Progress"}</span>
                      </div>
                    ))}
                    {tickets.slice(0, 2).map((t) => (
                      <div key={t.id} style={{ fontSize: 13, paddingBottom: 8, borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                        <span><strong>Support Ticket:</strong> {t.subject} ({t.status})</span>
                        <span style={{ fontSize: 12, color: "#64748b" }}>{t.updated_at ? new Date(t.updated_at).toLocaleDateString() : ""}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })()}

      {activeTab === "exams" && !selectedExam && (
        <div>
          <div style={{ marginBottom: 14 }}>
            <input
              style={{ ...s.input, minWidth: 240 }}
              placeholder="Search examinations..."
              value={examSearch}
              onChange={(e) => setExamSearch(e.target.value)}
            />
          </div>
          <div style={s.grid}>
            {exams.filter((ex) => !examSearch || ex.title.toLowerCase().includes(examSearch.toLowerCase())).length === 0 ? (
              <p>No examinations assigned.</p>
            ) : (
              exams
                .filter((ex) => !examSearch || ex.title.toLowerCase().includes(examSearch.toLowerCase()))
                .map((ex) => {
                  const nowMs = Date.now()
                  const isExpired = Boolean(ex.endTime && nowMs > new Date(ex.endTime).getTime())
                  const isUpcoming = Boolean(ex.startTime && nowMs < new Date(ex.startTime).getTime())
                  const statusLabel = ex.activeAttemptId ? "In Progress" : isExpired ? "Closed / Expired" : isUpcoming ? "Scheduled" : "Available"
                  const badgeBg = ex.activeAttemptId ? "#fef3c7" : isExpired ? "#fee2e2" : isUpcoming ? "#e0e7ff" : "#dcfce7"
                  const badgeText = ex.activeAttemptId ? "#92400e" : isExpired ? "#991b1b" : isUpcoming ? "#3730a3" : "#166534"
                  return (
              <div key={ex.id} style={s.card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6 }}>
                  <h3 style={{ ...s.cardTitle, margin: 0 }}>{ex.title}</h3>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 4, backgroundColor: badgeBg, color: badgeText }}>
                    {statusLabel}
                  </span>
                </div>
                <p style={s.meta}>
                  Duration: {ex.durationMinutes} min • Questions: {ex.questionCount} • Max Marks: {ex.totalMarks}
                </p>
                <p style={s.meta}>
                  Attempts Used: {ex.attemptsUsed} • Readiness: {readiness.verified ? "Verified" : "Check Required"}
                </p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                  <button
                    type="button"
                    style={{ ...s.primaryBtn, opacity: (isExpired || isUpcoming) && !ex.activeAttemptId ? 0.5 : 1, cursor: (isExpired || isUpcoming) && !ex.activeAttemptId ? "not-allowed" : "pointer" }}
                    disabled={(isExpired || isUpcoming) && !ex.activeAttemptId}
                    onClick={() => {
                      setSelectedExam(ex)
                      setInstructionsAck(false)
                      setLivenessChallenge(null)
                      setLivenessVerified(false)
                    }}
                  >
                    {ex.activeAttemptId ? "Resume Examination" : isExpired ? "Examination Closed" : isUpcoming ? "Not Yet Open" : ex.attemptsUsed > 0 ? "Retake Examination" : "Start Examination"}
                  </button>
                </div>
              </div>
                  )
                })
          )}
          </div>
        </div>
      )}

      {activeTab === "results" && !selectedScorecard && (() => {
        const completed = history.filter((h) => h.attemptStatus === "submitted" || h.attemptStatus === "terminated")
        const published = completed.filter((h) => h.published && h.result)
        const avgPct = published.length > 0 ? Math.round(published.reduce((sum, h) => sum + (h.result.percentage || 0), 0) / published.length) : null
        const highestPct = published.length > 0 ? Math.max(...published.map((h) => h.result.percentage || 0)) : null
        return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {published.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
              <div style={s.card}><div style={{ fontSize: 22, fontWeight: 700, color: "#0f2544" }}>{avgPct}%</div><div style={{ fontSize: 12, color: "#64748b" }}>Published Average</div></div>
              <div style={s.card}><div style={{ fontSize: 22, fontWeight: 700, color: "#15803d" }}>{highestPct}%</div><div style={{ fontSize: 12, color: "#64748b" }}>Highest Score</div></div>
              <div style={s.card}><div style={{ fontSize: 22, fontWeight: 700, color: "#0f2544" }}>{published.length}</div><div style={{ fontSize: 12, color: "#64748b" }}>Published Results</div></div>
            </div>
          )}
        <div style={s.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <h3 style={{ ...s.cardTitle, margin: 0 }}>Examination Results</h3>
            <button type="button" style={s.secondaryBtn} onClick={loadDashboard}>
              Refresh Results
            </button>
          </div>
          {completed.length === 0 ? (
            <p>No completed examinations yet.</p>
          ) : (
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Examination</th>
                  <th style={s.th}>Subject</th>
                  <th style={s.th}>Submitted</th>
                  <th style={s.th}>Marks</th>
                  <th style={s.th}>Percentage</th>
                  <th style={s.th}>Result</th>
                  <th style={s.th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {history
                  .filter((h) => h.attemptStatus === "submitted" || h.attemptStatus === "terminated")
                  .map((h) => (
                    <tr key={h.attemptId}>
                      <td style={s.td}>{h.examTitle}</td>
                      <td style={s.td}>{h.subjectName || "-"}</td>
                      <td style={s.td}>{h.submittedAt ? new Date(h.submittedAt).toLocaleString() : "-"}</td>
                      <td style={s.td}>
                        {h.published && h.result ? `${h.result.score} / ${h.result.totalMarks}` : "Awaiting Publication"}
                      </td>
                      <td style={s.td}>
                        {h.published && h.result ? `${h.result.percentage}%` : "Awaiting Publication"}
                      </td>
                      <td style={s.td}>
                        {h.published && h.result ? "Published" : "Pending Review"}
                      </td>
                      <td style={s.td}>
                        <button
                          type="button"
                          style={s.secondaryBtn}
                          disabled={!h.published || !h.result}
                          onClick={() => setSelectedScorecard(h)}
                        >
                          View Scorecard
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
        {completed.length > 0 && (
          <div style={s.card}>
            <h3 style={s.cardTitle}>Optional Examination Feedback</h3>
            {feedbackSubmitted ? (
              <p style={{ margin: 0, fontSize: 13, color: "#15803d" }}>Thank you! Your feedback has been recorded.</p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  await apiFetch("/v3/student/feedback", {
                    method: "POST",
                    body: JSON.stringify({
                      examId: completed[0]?.examId,
                      attemptId: completed[0]?.attemptId,
                      ...feedbackForm,
                    }),
                  })
                  setFeedbackSubmitted(true)
                }}
                style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}
              >
                <select style={s.input} value={feedbackForm.experience} onChange={(e) => setFeedbackForm({ ...feedbackForm, experience: e.target.value })}>
                  <option value="Excellent">Experience: Excellent</option>
                  <option value="Good">Experience: Good</option>
                  <option value="Fair">Experience: Fair</option>
                  <option value="Poor">Experience: Poor</option>
                </select>
                <select style={s.input} value={feedbackForm.usability} onChange={(e) => setFeedbackForm({ ...feedbackForm, usability: e.target.value })}>
                  <option value="Easy">Interface: Easy to Use</option>
                  <option value="Moderate">Interface: Moderate</option>
                  <option value="Difficult">Interface: Difficult</option>
                </select>
                <input
                  style={s.input}
                  placeholder="Optional comments or technical notes..."
                  value={feedbackForm.comments}
                  onChange={(e) => setFeedbackForm({ ...feedbackForm, comments: e.target.value })}
                />
                <button type="submit" style={s.secondaryBtn}>Submit Feedback</button>
              </form>
            )}
          </div>
        )}
        </div>
        )
      })()}

      {activeTab === "results" && selectedScorecard && (
        <div style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 4, overflow: "hidden" }}>
          <div style={{ background: "#0f2544", color: "#ffffff", padding: "18px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: "#cbd5e1" }}>RemoteExam</div>
              <h2 style={{ margin: "4px 0 0 0", fontSize: 20, fontWeight: 700 }}>Statement of Marks</h2>
            </div>
            <div style={{ fontSize: 12, color: "#cbd5e1" }}>Official Academic Record</div>
          </div>

          <div style={{ padding: 24 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginBottom: 20 }}>
              <tbody>
                <tr>
                  <td style={{ padding: "8px", border: "1px solid #e2e8f0" }}><strong>Student Name:</strong> {user.name}</td>
                  <td style={{ padding: "8px", border: "1px solid #e2e8f0" }}><strong>Student ID:</strong> {user.id}</td>
                </tr>
                <tr>
                  <td style={{ padding: "8px", border: "1px solid #e2e8f0" }}><strong>Department:</strong> {profile?.department_name || "-"}</td>
                  <td style={{ padding: "8px", border: "1px solid #e2e8f0" }}><strong>Semester:</strong> {profile?.semester || "-"}</td>
                </tr>
                <tr>
                  <td style={{ padding: "8px", border: "1px solid #e2e8f0" }}><strong>Subject:</strong> {selectedScorecard.subjectName || "-"}</td>
                  <td style={{ padding: "8px", border: "1px solid #e2e8f0" }}><strong>Examination:</strong> {selectedScorecard.examTitle}</td>
                </tr>
                <tr>
                  <td style={{ padding: "8px", border: "1px solid #e2e8f0" }} colSpan={2}>
                    <strong>Examination Date:</strong> {selectedScorecard.submittedAt ? new Date(selectedScorecard.submittedAt).toLocaleString() : "-"}
                  </td>
                </tr>
              </tbody>
            </table>

            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginBottom: 20 }}>
              <thead>
                <tr style={{ background: "#f8fafc" }}>
                  <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", textAlign: "left" }}>Maximum Marks</th>
                  <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", textAlign: "left" }}>Marks Obtained</th>
                  <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", textAlign: "left" }}>Percentage</th>
                  <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", textAlign: "left" }}>Final Result</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ padding: "10px 8px", border: "1px solid #cbd5e1" }}>{selectedScorecard.result.totalMarks}</td>
                  <td style={{ padding: "10px 8px", border: "1px solid #cbd5e1", fontWeight: 700 }}>{selectedScorecard.result.score}</td>
                  <td style={{ padding: "10px 8px", border: "1px solid #cbd5e1" }}>{selectedScorecard.result.percentage}%</td>
                  <td style={{ padding: "10px 8px", border: "1px solid #cbd5e1", fontWeight: 700 }}>{selectedScorecard.result.status?.toUpperCase()}</td>
                </tr>
              </tbody>
            </table>

            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" style={s.secondaryBtn} onClick={() => setSelectedScorecard(null)}>
                Back to Results
              </button>
              <button type="button" style={s.primaryBtn} onClick={() => window.print()}>
                Download Scorecard (Print / PDF)
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === "communication" && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>Announcements & Notices</h3>
          {announcements.length === 0 ? (
            <p>No announcements at this time.</p>
          ) : (
            announcements.map((a) => (
              <div key={a.id} style={{ padding: "12px 0", borderBottom: "1px solid #e2e8f0" }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{a.is_pinned ? "[Pinned] " : ""}{a.title}</div>
                <div style={{ fontSize: 13, color: "#475569", marginTop: 4 }}>{a.body}</div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "support" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={s.card}>
            <h3 style={s.cardTitle}>Frequently Asked Questions & Troubleshooting</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, fontSize: 13 }}>
              <div style={{ padding: 10, backgroundColor: "#f8fafc", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                <strong>Camera / Mic Not Detected</strong>
                <p style={{ margin: "4px 0 0 0", color: "#475569" }}>Ensure browser/app permissions are enabled and no other video call app is using the webcam.</p>
              </div>
              <div style={{ padding: 10, backgroundColor: "#f8fafc", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                <strong>Internet Disconnection</strong>
                <p style={{ margin: "4px 0 0 0", color: "#475569" }}>Your answers are saved locally and will automatically sync when connectivity returns.</p>
              </div>
              <div style={{ padding: 10, backgroundColor: "#f8fafc", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                <strong>Unpublished Results</strong>
                <p style={{ margin: "4px 0 0 0", color: "#475569" }}>Marks and scorecards appear automatically once officially approved and published by faculty/admin.</p>
              </div>
            </div>
          </div>
        <div style={s.card}>
          <h3 style={s.cardTitle}>Help & Support</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setError("")
              setInfo("")
              await apiFetch("/v3/tickets", { method: "POST", body: JSON.stringify(ticketForm) })
              setInfo("Support ticket submitted.")
              setTicketForm({ category: "General", subject: "", description: "" })
              loadDashboard()
            }}
            style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}
          >
            <input
              style={s.input}
              placeholder="Subject"
              value={ticketForm.subject}
              onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
              required
            />
            <textarea
              style={s.input}
              placeholder="Describe your issue..."
              value={ticketForm.description}
              onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
              required
            />
            <button type="submit" style={s.primaryBtn}>Submit Ticket</button>
          </form>
          {tickets.map((t) => (
            <div key={t.id} style={{ padding: "10px 0", borderBottom: "1px solid #e2e8f0", fontSize: 13 }}>
              <strong>{t.subject}</strong> — <span>{t.status}</span>
              {t.admin_reply && <div style={{ color: "#1d4ed8", marginTop: 4 }}>Reply: {t.admin_reply}</div>}
            </div>
          ))}
        </div>
        </div>
      )}

      {activeTab === "profile" && profile && (
        <div style={s.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 16, borderBottom: "1px solid #e2e8f0", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ width: 48, height: 48, borderRadius: "50%", backgroundColor: "#0f2544", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 18 }}>
                {(profile.name || "S").slice(0, 2).toUpperCase()}
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, color: "#0f2544" }}>{profile.name}</h3>
                <div style={{ fontSize: 12, color: "#64748b" }}>{profile.id} • Status: {profile.status}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#15803d", backgroundColor: "#dcfce7", padding: "4px 8px", borderRadius: 4 }}>
                Profile {Math.round(([profile.name, profile.email, profile.phone, profile.department, profile.semester, profile.section].filter(Boolean).length / 6) * 100)}% Complete
              </span>
            <button
              type="button"
              style={s.primaryBtn}
              onClick={() => {
                setEditingProfile(true)
                setProfileForm({ email: profile.email || "", phone: profile.phone || "", currentPassword: "" })
              }}
            >
              Edit Profile
            </button>
            </div>
          </div>

          {editingProfile && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setError("")
                setInfo("")
                try {
                  await apiFetch("/student/profile", {
                    method: "PATCH",
                    body: JSON.stringify(profileForm),
                  })
                  setInfo("Profile updated successfully.")
                  setEditingProfile(false)
                  loadDashboard()
                } catch (err) {
                  setError(err.message)
                }
              }}
              style={{ background: "#f8fafc", padding: 14, borderRadius: 8, border: "1px solid #e2e8f0", marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 10 }}
            >
              <input
                style={s.input}
                type="email"
                placeholder="Email Address"
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
              />
              <input
                style={s.input}
                placeholder="Mobile Number"
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
              />
              <input
                style={s.input}
                type="password"
                placeholder="Current Password (required)"
                value={profileForm.currentPassword}
                onChange={(e) => setProfileForm({ ...profileForm, currentPassword: e.target.value })}
                required
              />
              <button type="submit" style={s.primaryBtn}>Save Changes</button>
              <button type="button" style={s.secondaryBtn} onClick={() => setEditingProfile(false)}>Cancel</button>
            </form>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, fontSize: 13 }}>
            <div><strong>Full Name:</strong> {profile.name}</div>
            <div><strong>Student ID:</strong> {profile.id}</div>
            <div><strong>Email:</strong> {profile.email || "-"}</div>
            <div><strong>Mobile:</strong> {profile.phone || "-"}</div>
            <div><strong>Department:</strong> {profile.department_name || "-"}</div>
            <div><strong>Semester / Section:</strong> {profile.semester || "-"} / {profile.section || "-"}</div>
          </div>

          <h4 style={{ marginTop: 24, paddingTop: 16, borderTop: "1px solid #e2e8f0" }}>Password & Security</h4>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setError("")
              setInfo("")
              try {
                const res = await apiFetch("/student/change-password", {
                  method: "POST",
                  body: JSON.stringify(pwForm),
                })
                setInfo(res.message)
                setPwForm({ currentPassword: "", newPassword: "" })
              } catch (err) {
                setError(err.message)
              }
            }}
            style={{ display: "flex", flexWrap: "wrap", gap: 10 }}
          >
            <input
              style={s.input}
              type="password"
              placeholder="Current Password"
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              required
            />
            <input
              style={s.input}
              type="password"
              placeholder="New Password (min 6)"
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              required
            />
            <button type="submit" style={s.primaryBtn}>Update Password</button>
          </form>
        </div>
      )}

      {activeTab === "profile" && profile && (
        <div style={{ ...s.card, marginTop: 16 }}>
          <h3 style={s.cardTitle}>Personalization & Accessibility</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, fontSize: 13 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span>Appearance</span>
              <select style={s.input} value={preferences.appearance} onChange={(e) => setPreferences({ ...preferences, appearance: e.target.value })}>
                <option value="system">System Default</option>
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span>Text Size</span>
              <select style={s.input} value={preferences.textSize} onChange={(e) => setPreferences({ ...preferences, textSize: e.target.value })}>
                <option value="small">Small</option>
                <option value="medium">Medium (Default)</option>
                <option value="large">Large</option>
              </select>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={preferences.reducedMotion} onChange={(e) => setPreferences({ ...preferences, reducedMotion: e.target.checked })} />
              <span>Reduced Motion</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={preferences.showReminders} onChange={(e) => setPreferences({ ...preferences, showReminders: e.target.checked })} />
              <span>Show Smart Reminders</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={preferences.showTimeline} onChange={(e) => setPreferences({ ...preferences, showTimeline: e.target.checked })} />
              <span>Show Activity Timeline</span>
            </label>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button
              type="button"
              style={s.primaryBtn}
              onClick={async () => {
                await apiFetch("/v3/student/preferences", { method: "PUT", body: JSON.stringify(preferences) })
                setInfo("Personalization preferences saved.")
              }}
            >
              Save Preferences
            </button>
            <button
              type="button"
              style={s.secondaryBtn}
              onClick={async () => {
                const defaults = { appearance: "system", textSize: "medium", reducedMotion: false, notificationsEnabled: true, showTimeline: true, showReminders: true }
                setPreferences(defaults)
                await apiFetch("/v3/student/preferences", { method: "PUT", body: JSON.stringify(defaults) })
                setInfo("Preferences reset to defaults.")
              }}
            >
              Reset to Defaults
            </button>
          </div>
        </div>
      )}

      {activeTab === "exams" && selectedExam && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>{selectedExam.title} — Instructions & System Check</h3>
          <p>{selectedExam.instructions || "Follow all examination rules. Camera monitoring is active."}</p>
          {selectedExam.requiresAccessCode && (
            <input
              style={s.input}
              placeholder="Enter Access Code"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
            />
          )}
          <label style={{ display: "block", margin: "12px 0" }}>
            <input
              type="checkbox"
              checked={instructionsAck}
              onChange={(e) => setInstructionsAck(e.target.checked)}
            />{" "}
            I acknowledge the examination rules and camera monitoring disclosure.
          </label>

          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14, marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Device Readiness Check</strong>
              <button type="button" style={s.secondaryBtn} onClick={runDeviceReadiness}>
                {readiness.verified ? "Re-run Checks" : "Run Device Readiness Check"}
              </button>
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12 }}>
              <span>Backend: <strong>{readiness.network}</strong>{readiness.latencyMs !== null ? ` (${readiness.latencyMs}ms)` : ""}</span>
              <span>Camera: <strong>{readiness.camera}</strong></span>
              <span>Microphone: <strong>{readiness.microphone}</strong></span>
            </div>
          </div>

          <div style={{ background: "#060B18", color: "#f8fafc", padding: 20, borderRadius: 16, textAlign: "center", marginBottom: 14 }}>
            <div style={{ position: "relative", width: 220, height: 220, margin: "0 auto 12px", borderRadius: "50%", overflow: "hidden", border: "3px solid #3B82F6", boxShadow: "0 0 24px rgba(59,130,246,0.35)" }}>
              <video ref={videoRef} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }} />
            </div>

            {!livenessChallenge && (
              <button type="button" style={s.primaryBtn} onClick={startLivenessCheck}>
                Start Automatic Liveness Check
              </button>
            )}

            {livenessChallenge && !livenessVerified && (
              <div>
                <div style={{ fontSize: 12, color: "#93c5fd", marginBottom: 4 }}>
                  Step {livenessStepIdx + 1} of {livenessChallenge.challenges.length}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {CHALLENGE_LABELS[livenessChallenge.challenges[livenessStepIdx]] || livenessChallenge.challenges[livenessStepIdx]}
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>
                  Hold position briefly — verifying automatically...
                </div>
                {proctorWarning && (
                  <div style={{ marginTop: 8, fontSize: 12, color: "#fca5a5" }}>
                    {proctorWarning}
                  </div>
                )}
                {import.meta.env.DEV && livenessDebug && (
                  <div style={{ marginTop: 10, fontSize: 11, color: "#94a3b8", fontFamily: "monospace" }}>
                    Req: {livenessDebug.requested} | Det: {livenessDebug.detected} | Yaw: {livenessDebug.yaw} | Pitch: {livenessDebug.pitch} | Hold: {livenessDebug.hold}/3
                  </div>
                )}
              </div>
            )}

            {livenessVerified && (
              <div style={{ color: "#4ade80", fontWeight: 700 }}>
                ✓ Liveness Verified Automatically
              </div>
            )}
          </div>

          <div style={s.row}>
            <button
              type="button"
              style={s.secondaryBtn}
              onClick={() => {
                stopCamera()
                setSelectedExam(null)
              }}
            >
              Back
            </button>
            <button
              type="button"
              style={s.primaryBtn}
              disabled={!instructionsAck}
              onClick={handleStartExam}
            >
              Enter Examination
            </button>
          </div>
        </div>
      )}

      {activeTab === "history" && (
        <div style={s.card}>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Exam</th>
                <th style={s.th}>Status</th>
                <th style={s.th}>Result</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.attemptId}>
                  <td style={s.td}>{h.examTitle}</td>
                  <td style={s.td}>{h.attemptStatus}</td>
                  <td style={s.td}>
                    {h.published && h.result
                      ? `${h.result.score} / ${h.result.totalMarks} (${h.result.percentage}%)`
                      : "Pending Publication"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardLayout>
  )
}

const s = {
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 },
  card: { backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 20, marginBottom: 16 },
  cardTitle: { margin: "0 0 8px 0", fontSize: 16, color: "#0f2544" },
  meta: { fontSize: 13, color: "#64748b", marginBottom: 12 },
  input: { padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 },
  primaryBtn: { padding: "8px 16px", borderRadius: 6, border: "none", backgroundColor: "#1d4ed8", color: "#fff", fontWeight: 600, cursor: "pointer" },
  secondaryBtn: { padding: "8px 14px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#f8fafc", color: "#0f172a", cursor: "pointer" },
  row: { display: "flex", gap: 10, marginTop: 12 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { textAlign: "left", padding: "10px 8px", borderBottom: "2px solid #e2e8f0" },
  td: { padding: "10px 8px", borderBottom: "1px solid #f1f5f9" },
  alertError: { backgroundColor: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", padding: "10px 14px", borderRadius: 8, marginBottom: 12, fontSize: 13 },
  alertSuccess: { backgroundColor: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534", padding: "10px 14px", borderRadius: 8, marginBottom: 12, fontSize: 13 },
  examShell: { minHeight: "100vh", backgroundColor: "#f4f7fb", padding: 20 },
  examHeader: { display: "flex", justifyContent: "space-between", backgroundColor: "#0f2544", color: "#fff", padding: "12px 20px", borderRadius: 8, marginBottom: 16 },
  examBody: { display: "grid", gridTemplateColumns: "1fr 260px", gap: 20 },
  questionCard: { backgroundColor: "#fff", borderRadius: 10, padding: 24, border: "1px solid #e2e8f0" },
  optionsList: { display: "flex", flexDirection: "column", gap: 10, margin: "16px 0" },
  optionItem: { padding: 10, border: "1px solid #e2e8f0", borderRadius: 6, cursor: "pointer" },
  camCard: { backgroundColor: "#fff", borderRadius: 10, padding: 12, border: "1px solid #e2e8f0", height: "fit-content" },
  video: { width: "100%", borderRadius: 6, backgroundColor: "#0f172a" },
}
