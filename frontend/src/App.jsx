import { useEffect, useRef, useState } from "react"
import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision"
import faceDetectorModel from "./assets/blaze_face_short_range.tflite?url"
import "./App.css"
import { API_BASE } from "./config/api"
import AdminPortal from "./features/admin/AdminPortal"
import FacultyPortal from "./features/faculty/FacultyPortal"
import StudentPortal from "./features/student/StudentPortal"
import LoginPage from "./features/authentication/LoginPage"
import PublicVerifyPage from "./components/PublicVerifyPage"

function App() {
  const verifyToken = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("verify") : null
  if (verifyToken) return <PublicVerifyPage token={verifyToken} />
  const [studentId, setStudentId] = useState("")
  const [password, setPassword] = useState("")
  const [studentName, setStudentName] = useState("")
  const [userRole, setUserRole] = useState("")
  const [token, setToken] = useState("")

  const [loggedIn, setLoggedIn] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  const [exams, setExams] = useState([])
  const [activeAttempts, setActiveAttempts] = useState({})
  const [selectedExam, setSelectedExam] = useState(null)
  const [questions, setQuestions] = useState([])

  const [attemptId, setAttemptId] = useState(null)
  const [examStarted, setExamStarted] = useState(false)
  const [currentQuestion, setCurrentQuestion] = useState(0)
  const [answers, setAnswers] = useState({})
  const [timeLeft, setTimeLeft] = useState(0)

  const [examFinished, setExamFinished] = useState(false)
  const [result, setResult] = useState(null)

  // ============================================================
  // EXAM SECURITY STATE
  // ============================================================

  const [focusViolations, setFocusViolations] =
    useState(0)

  const [focusWarning, setFocusWarning] =
    useState(false)

  const [securityEventCount, setSecurityEventCount] =
    useState(0)

  const [proctorStatus, setProctorStatus] =
    useState("ready")

  const [isOnline, setIsOnline] =
    useState(() => navigator.onLine)

  const [answerSyncStatus, setAnswerSyncStatus] =
    useState("saved")

  const answerSyncTimerRef = useRef(null)
  const pendingSubmitRef = useRef(false)

  // ============================================================
  // CAMERA / WEBCAM STATE
  // ============================================================

  const videoRef = useRef(null)
  const cameraStreamRef = useRef(null)
  const cameraDetectionVideoRef = useRef(null)
  const faceDetectorRef = useRef(null)
  const lowLightFaceDetectorRef = useRef(null)
  const lowLightCanvasRef = useRef(null)
  const brightnessSampleRef = useRef(0)
  const faceDetectionBusyRef = useRef(false)
  const faceDetectionTimerRef = useRef(null)
  const livenessVideoRef = useRef(null)
  const latestFaceMetricsRef = useRef(null)
  const livenessBaselineRef = useRef(null)
  const cameraStoppingRef = useRef(false)
  const examStartedRef = useRef(false)
  const attemptIdRef = useRef(null)
  const proctorStateRef = useRef({
    noFaceFrames: 0,
    multipleFaceFrames: 0,
    lastStableState: "single",
    cameraDisconnected: false,
    lastEventAt: {}
  })

  const [cameraStatus, setCameraStatus] =
    useState("idle")

  const [cameraError, setCameraError] =
    useState("")

  const [faceDetectionStatus, setFaceDetectionStatus] =
    useState("idle")

  const [faceCount, setFaceCount] =
    useState(0)

  const [faceDetectionError, setFaceDetectionError] =
    useState("")

  const [lowLightMode, setLowLightMode] =
    useState(false)

  const [cameraBrightness, setCameraBrightness] =
    useState(0)

  const [livenessActive, setLivenessActive] =
    useState(false)

  const [livenessPhase, setLivenessPhase] =
    useState("idle")

  const [livenessMessage, setLivenessMessage] =
    useState("")

  const [livenessProgress, setLivenessProgress] =
    useState(0)

  const [livenessError, setLivenessError] =
    useState("")

  // ============================================================
  // ADMIN STATE
  // ============================================================

  const [adminStats, setAdminStats] = useState(null)
  const [adminExams, setAdminExams] = useState([])
  const [adminStudents, setAdminStudents] = useState([])
  const [adminResults, setAdminResults] = useState([])

  const [showCreateExam, setShowCreateExam] = useState(false)

  const [newExam, setNewExam] = useState({
    title: "",
    description: "",
    durationMinutes: 60,
    type: "MCQ"
  })

  const [selectedAdminExam, setSelectedAdminExam] =
    useState(null)

  const [adminQuestions, setAdminQuestions] =
    useState([])

  const [showQuestionManager, setShowQuestionManager] =
    useState(false)

  const [newQuestion, setNewQuestion] = useState({
    question: "",
    options: ["", "", "", ""],
    answer: ""
  })

  const [editingQuestionId, setEditingQuestionId] =
    useState(null)

  const [editQuestion, setEditQuestion] = useState({
    question: "",
    options: ["", "", "", ""],
    answer: ""
  })

  const [selectedResult, setSelectedResult] =
    useState(null)

  const [showResultDetails, setShowResultDetails] =
    useState(false)

  const [showCreateStudent, setShowCreateStudent] =
    useState(false)

  const [newStudent, setNewStudent] = useState({
    id: "",
    name: "",
    email: "",
    password: ""
  })

  useEffect(() => {
    examStartedRef.current = examStarted
    attemptIdRef.current = attemptId
  }, [examStarted, attemptId])

  // ============================================================
  // API
  // ============================================================

  async function apiRequest(
    endpoint,
    options = {}
  ) {
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    const response = await fetch(
      `${API_BASE}${endpoint}`,
      {
        ...options,
        headers
      }
    )

    const data = await response.json()

    if (!response.ok) {
      throw new Error(
        data.message || "Request failed."
      )
    }

    return data
  }

  // ============================================================
  // LOGIN
  // ============================================================

  async function handleLogin(event) {
    event.preventDefault()

    setLoading(true)
    setError("")

    try {
      const data = await fetch(
        `${API_BASE}/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            studentId,
            password
          })
        }
      ).then(async (response) => {
        const body = await response.json()

        if (!response.ok) {
          throw new Error(
            body.message || "Login failed."
          )
        }

        return body
      })

      localStorage.setItem(
        "remoteExamToken",
        data.token
      )

      localStorage.setItem(
        "remoteExamStudent",
        JSON.stringify(data.student)
      )

      setToken(data.token)
      setStudentId(data.student.id)
      setStudentName(data.student.name)
      setUserRole(data.student.role)
      setLoggedIn(true)

      setPassword("")

      if (data.student.role === "admin") {
        await loadAdminData(data.token)
      } else {
        await loadExams(data.token)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // LOAD EXAMS
  // ============================================================

  async function loadExams(authToken = token) {
    try {
      const headers = {
        Authorization: `Bearer ${authToken}`
      }

      const [examsResponse, attemptsResponse] =
        await Promise.all([
          fetch(
            `${API_BASE}/exams`,
            { headers }
          ),
          fetch(
            `${API_BASE}/exams/active-attempts`,
            { headers }
          )
        ])

      const examsData = await examsResponse.json()
      const attemptsData =
        await attemptsResponse.json()

      if (!examsResponse.ok) {
        throw new Error(
          examsData.message ||
            "Unable to load exams."
        )
      }

      if (!attemptsResponse.ok) {
        throw new Error(
          attemptsData.message ||
            "Unable to load active exam attempts."
        )
      }

      setExams(examsData)
      setActiveAttempts(
        attemptsData.attempts || {}
      )
    } catch (err) {
      setError(err.message)
    }
  }

  // ============================================================
  // LOAD ADMIN DATA
  // ============================================================

  async function loadAdminData(authToken = token) {
    try {
      setLoading(true)

      const headers = {
        Authorization: `Bearer ${authToken}`
      }

      const [
        statsResponse,
        examsResponse,
        studentsResponse,
        resultsResponse
      ] = await Promise.all([
        fetch(
          `${API_BASE}/admin/dashboard`,
          { headers }
        ),
        fetch(
          `${API_BASE}/admin/exams`,
          { headers }
        ),
        fetch(
          `${API_BASE}/admin/students`,
          { headers }
        ),
        fetch(
          `${API_BASE}/admin/results`,
          { headers }
        )
      ])

      const stats = await statsResponse.json()
      const examsData = await examsResponse.json()
      const studentsData =
        await studentsResponse.json()
      const resultsData =
        await resultsResponse.json()

      setAdminStats(stats)
      setAdminExams(examsData)
      setAdminStudents(studentsData)
      setAdminResults(resultsData)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // RESTORE SESSION
  // ============================================================

  useEffect(() => {
    const savedToken =
      localStorage.getItem(
        "remoteExamToken"
      )

    const savedStudent =
      localStorage.getItem(
        "remoteExamStudent"
      )

    if (
      savedToken &&
      savedStudent
    ) {
      try {
        const student =
          JSON.parse(savedStudent)

        setToken(savedToken)
        setStudentId(student.id)
        setStudentName(student.name)
        setUserRole(student.role)
        setLoggedIn(true)

        if (student.role === "admin") {
          loadAdminData(savedToken)
        } else {
          loadExams(savedToken)
        }
      } catch {
        localStorage.removeItem(
          "remoteExamToken"
        )

        localStorage.removeItem(
          "remoteExamStudent"
        )
      }
    }
  }, [])

  // ============================================================
  // AUTO REFRESH STUDENT EXAMS
  // ============================================================

  useEffect(() => {
    if (
      !loggedIn ||
      userRole !== "student" ||
      !token ||
      examStarted
    ) {
      return
    }

    const refreshExams = () => {
      loadExams(token)
    }

    refreshExams()

    const interval = setInterval(
      refreshExams,
      15000
    )

    return () => {
      clearInterval(interval)
    }
  }, [loggedIn, userRole, token, examStarted])

  // ============================================================
  // CAMERA / WEBCAM
  // ============================================================

  function stopCamera() {
    cameraStoppingRef.current = true

    if (faceDetectionTimerRef.current) {
      clearInterval(faceDetectionTimerRef.current)
      faceDetectionTimerRef.current = null
    }

    faceDetectionBusyRef.current = false

    if (cameraDetectionVideoRef.current) {
      cameraDetectionVideoRef.current.pause()
      cameraDetectionVideoRef.current.srcObject = null
      cameraDetectionVideoRef.current = null
    }

    if (cameraStreamRef.current) {
      cameraStreamRef.current
        .getTracks()
        .forEach((track) => track.stop())

      cameraStreamRef.current = null
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    setCameraStatus("idle")
    setFaceDetectionStatus("idle")
    setFaceCount(0)
    setFaceDetectionError("")
    setLowLightMode(false)
    setCameraBrightness(0)
    brightnessSampleRef.current = 0
    setLivenessActive(false)
    setLivenessPhase("idle")
    setLivenessMessage("")
    setLivenessProgress(0)
    setLivenessError("")
    latestFaceMetricsRef.current = null
    livenessBaselineRef.current = null

    proctorStateRef.current = {
      noFaceFrames: 0,
      multipleFaceFrames: 0,
      lastStableState: "single",
      cameraDisconnected: false,
      lastEventAt: {}
    }

    setProctorStatus("ready")
    setSecurityEventCount(0)

    cameraStoppingRef.current = false
  }

  // ------------------------------------------------------------
  // CAMERA QUALITY / LOW-LIGHT SUPPORT
  // ------------------------------------------------------------

  function getCameraBrightness(video) {
    if (
      !video ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight
    ) {
      return 0
    }

    let canvas = lowLightCanvasRef.current

    if (!canvas) {
      canvas = document.createElement("canvas")
      canvas.width = 160
      canvas.height = 90
      lowLightCanvasRef.current = canvas
    }

    const context = canvas.getContext("2d", {
      willReadFrequently: true
    })

    if (!context) {
      return 0
    }

    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    )

    const pixels = context.getImageData(
      0,
      0,
      canvas.width,
      canvas.height
    ).data

    let total = 0
    let samples = 0

    // Sample every 8th pixel. This is enough for a reliable
    // brightness estimate without doing expensive processing.
    for (let i = 0; i < pixels.length; i += 32) {
      const r = pixels[i]
      const g = pixels[i + 1]
      const b = pixels[i + 2]

      total +=
        0.2126 * r +
        0.7152 * g +
        0.0722 * b

      samples += 1
    }

    return samples ? total / samples : 0
  }

  async function improveCameraExposure(stream) {
    try {
      const track = stream?.getVideoTracks?.()[0]

      if (!track) {
        return
      }

      const capabilities =
        typeof track.getCapabilities === "function"
          ? track.getCapabilities()
          : {}

      const advanced = {}

      // Let the webcam continuously adapt its exposure when the
      // browser/driver exposes this control.
      if (
        Array.isArray(capabilities.exposureMode) &&
        capabilities.exposureMode.includes("continuous")
      ) {
        advanced.exposureMode = "continuous"
      }

      // Some laptop webcams expose exposure compensation. We only
      // request a moderate boost; the value is clamped to the actual
      // hardware-supported range.
      if (
        capabilities.exposureCompensation &&
        Number.isFinite(capabilities.exposureCompensation.min) &&
        Number.isFinite(capabilities.exposureCompensation.max)
      ) {
        const min = capabilities.exposureCompensation.min
        const max = capabilities.exposureCompensation.max
        const target = min + (max - min) * 0.55

        advanced.exposureCompensation = target
      }

      if (Object.keys(advanced).length > 0) {
        await track.applyConstraints({
          advanced: [advanced]
        })

        console.log(
          "[CAMERA] Automatic low-light exposure support enabled",
          advanced
        )
      }
    } catch (err) {
      // Exposure controls are hardware/browser dependent. Failure here
      // must never prevent the camera from working.
      console.log(
        "[CAMERA] Hardware exposure adjustment unavailable:",
        err?.message || err
      )
    }
  }

  async function prepareLowLightDetector(vision) {
    if (lowLightFaceDetectorRef.current) {
      return lowLightFaceDetectorRef.current
    }

    try {
      const detector =
        await FaceDetector.createFromOptions(
          vision,
          {
            baseOptions: {
              modelAssetPath: faceDetectorModel
            },
            runningMode: "IMAGE",
            // Lower threshold is intentional for dark frames. The
            // detector is used only after the frame is classified as
            // low-light and gamma-enhanced.
            minDetectionConfidence: 0.20,
            minSuppressionThreshold: 0.25
          }
        )

      lowLightFaceDetectorRef.current = detector
      return detector
    } catch (err) {
      console.warn(
        "[AI] Low-light detector could not be created:",
        err?.message || err
      )
      return null
    }
  }

  function enhanceLowLightFrame(video) {
    let canvas = lowLightCanvasRef.current

    if (!canvas) {
      canvas = document.createElement("canvas")
      lowLightCanvasRef.current = canvas
    }

    // Keep the processing resolution moderate so the desktop app does
    // not waste CPU/GPU resources on a full 1280x720 image.
    const sourceWidth = video.videoWidth || 1280
    const sourceHeight = video.videoHeight || 720
    const scale = Math.min(1, 640 / sourceWidth)

    canvas.width = Math.max(320, Math.round(sourceWidth * scale))
    canvas.height = Math.max(240, Math.round(sourceHeight * scale))

    const context = canvas.getContext("2d", {
      willReadFrequently: true
    })

    if (!context) {
      return null
    }

    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    )

    const image = context.getImageData(
      0,
      0,
      canvas.width,
      canvas.height
    )

    const data = image.data

    // Gamma correction lifts shadow detail without simply multiplying
    // every pixel, which would wash out already bright areas.
    const gamma = 0.68
    const lookup = new Uint8Array(256)

    for (let i = 0; i < 256; i += 1) {
      lookup[i] = Math.min(
        255,
        Math.round(
          255 * Math.pow(i / 255, gamma)
        )
      )
    }

    for (let i = 0; i < data.length; i += 4) {
      data[i] = lookup[data[i]]
      data[i + 1] = lookup[data[i + 1]]
      data[i + 2] = lookup[data[i + 2]]
    }

    context.putImageData(image, 0, 0)

    return canvas
  }

  async function startCamera() {
    cameraStoppingRef.current = false
    if (cameraStreamRef.current) {
      if (videoRef.current) {
        videoRef.current.srcObject = cameraStreamRef.current

        try {
          await videoRef.current.play()
        } catch {
          // Chromium may wait for the video element to render.
        }
      }

      setCameraStatus("ready")
      return true
    }

    setCameraError("")
    setCameraStatus("requesting")

    try {
      if (
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        throw new Error(
          "Camera access is not supported by this environment."
        )
      }

      const stream =
        await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280, min: 640 },
            height: { ideal: 720, min: 480 },
            facingMode: "user"
          },
          audio: false
        })

      cameraStreamRef.current = stream

      await improveCameraExposure(stream)

      stream.getVideoTracks().forEach((track) => {
        track.addEventListener("ended", () => {
          if (
            cameraStoppingRef.current ||
            !examStartedRef.current ||
            !attemptIdRef.current
          ) {
            return
          }

          setCameraStatus("error")
          setCameraError(
            "The webcam was disconnected or stopped. Reconnect the camera to continue the examination."
          )
          setProctorStatus("camera-disconnected")

          recordSecurityEvent("CAMERA_DISCONNECTED")
        })
      })

      // Create a dedicated hidden video element for AI face detection.
      // This allows face detection to begin before the React exam UI
      // has finished rendering its visible camera preview.
      const detectionVideo = document.createElement("video")
      detectionVideo.autoplay = true
      detectionVideo.muted = true
      detectionVideo.playsInline = true
      detectionVideo.setAttribute("playsinline", "true")
      detectionVideo.width = 1280
      detectionVideo.height = 720
      detectionVideo.srcObject = stream
      cameraDetectionVideoRef.current = detectionVideo

      try {
        if (detectionVideo.readyState < 2) {
          await new Promise((resolve) => {
            const timeout = setTimeout(resolve, 2500)

            detectionVideo.onloadedmetadata = () => {
              clearTimeout(timeout)
              resolve()
            }
          })
        }

        await detectionVideo.play()
      } catch {
        // Chromium may wait for the media element to become ready.
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream

        try {
          await videoRef.current.play()
        } catch {
          // Chromium may wait for the video element to render.
        }
      }

      setCameraStatus("ready")
      return true
    } catch (err) {
      console.error("Unable to start camera:", err)
      setCameraStatus("error")
      setCameraError(
        err?.message ||
          "Unable to access the camera."
      )
      return false
    }
  }

  // Start the camera whenever an examination begins.
  useEffect(() => {
    if (!examStarted) {
      stopCamera()
      return
    }

    let cancelled = false

    const initializeCamera = async () => {
      const started = await startCamera()

      if (cancelled && started) {
        stopCamera()
      }
    }

    initializeCamera()

    return () => {
      cancelled = true
      stopCamera()
    }
  }, [examStarted])

  useEffect(() => {
    if (!livenessActive || !livenessVideoRef.current) {
      return
    }

    const video = livenessVideoRef.current
    const stream = cameraStreamRef.current

    if (!stream) {
      return
    }

    video.srcObject = stream
    video.muted = true
    video.playsInline = true

    video.play().catch(() => {
      // Chromium may wait for the video element to render.
    })

    return () => {
      if (video.srcObject === stream) {
        video.pause()
        video.srcObject = null
      }
    }
  }, [livenessActive])

  // ============================================================
  // AI FACE DETECTION
  // ============================================================

  async function initializeFaceDetector() {
    if (faceDetectorRef.current) {
      return true
    }

    setFaceDetectionStatus("loading")
    setFaceDetectionError("")

    try {
      // Load MediaPipe WASM locally. This is important for the
      // packaged Electron application because the exam must not
      // depend on an external CDN being reachable.
      const wasmPath = new URL(
        "./mediapipe/wasm/",
        window.location.href
      ).href

      console.log(
        "[AI] Loading MediaPipe WASM from:",
        wasmPath
      )

      const vision =
        await FilesetResolver.forVisionTasks(
          wasmPath
        )

      const detector =
        await FaceDetector.createFromOptions(
          vision,
          {
            baseOptions: {
              modelAssetPath: faceDetectorModel
            },
            runningMode: "VIDEO",
            minDetectionConfidence: 0.25,
            minSuppressionThreshold: 0.25
          }
        )

      faceDetectorRef.current = detector

      // Prepare the low-light detector once. It shares the same local
      // MediaPipe WASM runtime and model, so detection does not need to
      // reload anything from the network on every dark frame.
      await prepareLowLightDetector(vision)

      setFaceDetectionStatus("ready")

      return true
    } catch (err) {
      console.error(
        "Unable to initialize face detector:",
        err
      )

      setFaceDetectionStatus("error")
      setFaceDetectionError(
        err?.message ||
          "Unable to initialize the face detection model."
      )

      return false
    }
  }

  async function detectFaces() {
    const detector = faceDetectorRef.current
    const video =
      videoRef.current ||
      cameraDetectionVideoRef.current

    if (
      !detector ||
      !video ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight ||
      faceDetectionBusyRef.current
    ) {
      return null
    }

    faceDetectionBusyRef.current = true

    try {
      // Estimate brightness on every detection pass. Very dark frames
      // are processed through a second, low-light-tuned detector using
      // gamma correction. Normal frames continue using the faster video
      // detector.
      const brightness = getCameraBrightness(video)
      brightnessSampleRef.current = brightness
      setCameraBrightness(Math.round(brightness))

      const isLowLight = brightness > 0 && brightness < 62
      setLowLightMode(isLowLight)

      let detections = []

      if (isLowLight) {
        try {
          const lowLightDetector =
            lowLightFaceDetectorRef.current

          const enhancedCanvas =
            enhanceLowLightFrame(video)

          if (
            lowLightDetector &&
            enhancedCanvas
          ) {
            const result =
              lowLightDetector.detect(
                enhancedCanvas
              )

            detections =
              result?.detections || []
          }
        } catch (lowLightError) {
          console.warn(
            "[AI] Low-light enhancement failed; using normal detector:",
            lowLightError?.message || lowLightError
          )
        }
      }

      // Fall back to the normal video detector if the enhanced path
      // was unavailable or returned nothing. This keeps the system
      // tolerant rather than making low-light conditions worse.
      if (detections.length === 0) {
        const result =
          detector.detectForVideo(
            video,
            performance.now()
          )

        detections =
          result?.detections || []
      }

      const count = detections.length

      if (count === 1) {
        const detection = detections[0]
        const box = detection?.boundingBox

        if (box && video.videoWidth && video.videoHeight) {
          latestFaceMetricsRef.current = {
            centerX:
              (box.originX + box.width / 2) /
              video.videoWidth,
            centerY:
              (box.originY + box.height / 2) /
              video.videoHeight,
            width:
              box.width / video.videoWidth,
            height:
              box.height / video.videoHeight,
            timestamp: Date.now()
          }
        }
      } else {
        latestFaceMetricsRef.current = null
      }

      setFaceCount(count)

      if (count === 1) {
        setFaceDetectionStatus("single")
      } else if (count === 0) {
        setFaceDetectionStatus("none")
      } else {
        setFaceDetectionStatus("multiple")
      }

      return count
    } catch (err) {
      console.error(
        "Face detection failed:",
        err
      )

      setFaceDetectionStatus("error")
      setFaceDetectionError(
        err?.message ||
          "Face detection failed."
      )

      return null
    } finally {
      faceDetectionBusyRef.current = false
    }
  }

  async function waitForSingleFace(
    timeoutMs = 15000
  ) {
    const startedAt = Date.now()
    let stableSingleFaceFrames = 0
    let lastValidDetectionAt = 0

    while (Date.now() - startedAt < timeoutMs) {
      const count = await detectFaces()

      if (count === 1) {
        stableSingleFaceFrames += 1
        lastValidDetectionAt = Date.now()

        // Require several consecutive successful detections instead of
        // trusting one frame. This prevents a temporary missed frame
        // from blocking the student.
        const requiredStableFrames =
          lowLightMode ? 3 : 4

        if (stableSingleFaceFrames >= requiredStableFrames) {
          return true
        }
      } else if (count === 0) {
        // Allow one or two occasional missed frames without immediately
        // resetting the startup check.
        if (
          lastValidDetectionAt &&
          Date.now() - lastValidDetectionAt < 900
        ) {
          // Keep the current stability count.
        } else {
          stableSingleFaceFrames = 0
        }
      } else if (count !== null) {
        stableSingleFaceFrames = 0
      }

      await new Promise((resolve) =>
        setTimeout(resolve, 180)
      )
    }

    return false
  }

  async function runPreExamLiveness() {
    const startedAt = Date.now()
    const timeoutMs = 60000

    livenessBaselineRef.current = null
    latestFaceMetricsRef.current = null

    setLivenessActive(true)
    setLivenessError("")
    setLivenessProgress(0)
    setLivenessPhase("center")
    setLivenessMessage(
      "Look directly at the camera and keep your face inside the frame."
    )

    // Give the video/detector a short warm-up period.
    await new Promise((resolve) => setTimeout(resolve, 700))

    const baselineSamples = []

    while (Date.now() - startedAt < timeoutMs) {
      const count = await detectFaces()
      const metrics = latestFaceMetricsRef.current

      if (count === 1 && metrics) {
        baselineSamples.push(metrics)

        const requiredBaselineSamples =
          lowLightMode ? 4 : 5

        if (baselineSamples.length >= requiredBaselineSamples) {
          const recent = baselineSamples.slice(-requiredBaselineSamples)
          const baseline = {
            centerX:
              recent.reduce((sum, item) => sum + item.centerX, 0) /
              recent.length,
            centerY:
              recent.reduce((sum, item) => sum + item.centerY, 0) /
              recent.length,
            width:
              recent.reduce((sum, item) => sum + item.width, 0) /
              recent.length
          }

          livenessBaselineRef.current = baseline
          break
        }
      } else {
        baselineSamples.length = 0
      }

      await new Promise((resolve) => setTimeout(resolve, 180))
    }

    if (!livenessBaselineRef.current) {
      setLivenessPhase("error")
      setLivenessError(
        "We could not get a stable view of your face. Sit closer, improve the lighting, and try again."
      )
      setLivenessMessage(
        "Liveness check could not start."
      )
      return false
    }

    const baseline = livenessBaselineRef.current

    // IMPORTANT:
    // The webcam preview is usually mirrored. Therefore the student's
    // physical LEFT/RIGHT can appear reversed in the video coordinates.
    // We intentionally detect the first movement in EITHER direction,
    // remember which direction was detected, and then require movement
    // in the OPPOSITE direction. This makes the liveness check work
    // correctly on mirrored webcams as well.

    setLivenessPhase("side1")
    setLivenessMessage(
      "Slowly move your head to either the LEFT or RIGHT side, then hold it briefly."
    )
    setLivenessProgress(25)

    let firstSideDetected = false
    let firstDirection = 0
    const movementThreshold =
      lowLightMode ? 0.045 : 0.06

    while (Date.now() - startedAt < timeoutMs) {
      const count = await detectFaces()
      const metrics = latestFaceMetricsRef.current

      if (count === 1 && metrics) {
        const horizontalMove =
          metrics.centerX - baseline.centerX

        if (horizontalMove <= -movementThreshold) {
          firstSideDetected = true
          firstDirection = -1
          setLivenessProgress(50)
          break
        }

        if (horizontalMove >= movementThreshold) {
          firstSideDetected = true
          firstDirection = 1
          setLivenessProgress(50)
          break
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 150))
    }

    if (!firstSideDetected) {
      setLivenessPhase("error")
      setLivenessError(
        "The side movement was not detected. Move your head a little farther to either side and hold for a moment."
      )
      setLivenessMessage(
        "Liveness check timed out."
      )
      return false
    }

    // Require movement in the opposite direction.
    setLivenessPhase("side2")
    setLivenessMessage(
      "Now slowly move your head to the OTHER side of the camera view."
    )
    setLivenessProgress(50)

    let secondSideDetected = false

    while (Date.now() - startedAt < timeoutMs) {
      const count = await detectFaces()
      const metrics = latestFaceMetricsRef.current

      if (count === 1 && metrics) {
        const horizontalMove =
          metrics.centerX - baseline.centerX

        if (
          firstDirection === -1 &&
          horizontalMove >= movementThreshold
        ) {
          secondSideDetected = true
          setLivenessProgress(75)
          break
        }

        if (
          firstDirection === 1 &&
          horizontalMove <= -movementThreshold
        ) {
          secondSideDetected = true
          setLivenessProgress(75)
          break
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 150))
    }

    if (!secondSideDetected) {
      setLivenessPhase("error")
      setLivenessError(
        "The movement to the opposite side was not detected. Move slowly to the other side and try again."
      )
      setLivenessMessage(
        "Liveness check timed out."
      )
      return false
    }

    // Step 3: return to the original position.
    setLivenessPhase("center")
    setLivenessMessage(
      "Return your face to the center and look directly at the camera."
    )
    setLivenessProgress(75)

    let centerDetected = false

    while (Date.now() - startedAt < timeoutMs) {
      const count = await detectFaces()
      const metrics = latestFaceMetricsRef.current

      if (count === 1 && metrics) {
        const horizontalDistance =
          Math.abs(metrics.centerX - baseline.centerX)
        const verticalDistance =
          Math.abs(metrics.centerY - baseline.centerY)

        if (
          horizontalDistance <=
            (lowLightMode ? 0.085 : 0.07) &&
          verticalDistance <=
            (lowLightMode ? 0.12 : 0.10)
        ) {
          centerDetected = true
          break
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 180))
    }

    if (!centerDetected) {
      setLivenessPhase("error")
      setLivenessError(
        "Please return to the center of the camera frame and try again."
      )
      setLivenessMessage(
        "Liveness check timed out."
      )
      return false
    }

    setLivenessPhase("verified")
    setLivenessProgress(100)
    setLivenessMessage(
      "Liveness verified. Starting your examination..."
    )

    await new Promise((resolve) => setTimeout(resolve, 600))

    return true
  }

  // ============================================================
  // SECURITY EVENT RECORDING
  // ============================================================

  async function recordSecurityEvent(type) {
    if (!attemptId || !selectedExam) {
      return null
    }

    const now = Date.now()
    const lastEventAt =
      proctorStateRef.current.lastEventAt[type] || 0

    // Avoid flooding the backend when a condition persists.
    const cooldown =
      type === "FOCUS_LOST" ||
      type === "FOCUS_RESTORED"
        ? 1500
        : 5000

    if (now - lastEventAt < cooldown) {
      return null
    }

    proctorStateRef.current.lastEventAt[type] = now

    try {
      const data = await apiRequest(
        `/exams/${selectedExam.id}/security-events`,
        {
          method: "POST",
          body: JSON.stringify({
            attemptId,
            type,
            occurredAt: new Date(now).toISOString()
          })
        }
      )

      const total = Number(
        data.securityEvents?.total ??
        securityEventCount + 1
      )

      setSecurityEventCount(total)

      return data
    } catch (err) {
      console.error(
        `Unable to record ${type} security event:`,
        err
      )
      return null
    }
  }

  async function monitorFaceDuringExam() {
    if (!examStarted) {
      return
    }

    const count = await detectFaces()

    if (count === null) {
      return
    }

    const state = proctorStateRef.current

    if (count === 1) {
      state.noFaceFrames = 0
      state.multipleFaceFrames = 0

      if (state.lastStableState !== "single") {
        await recordSecurityEvent("FACE_RETURNED")
      }

      state.lastStableState = "single"
      setProctorStatus("normal")
      return
    }

    if (count === 0) {
      state.noFaceFrames += 1
      state.multipleFaceFrames = 0

      setProctorStatus("no-face")

      // Require several consecutive missed detections before logging.
      if (state.noFaceFrames === 4) {
        await recordSecurityEvent("NO_FACE")
        state.lastStableState = "no-face"
      }

      return
    }

    if (count >= 2) {
      state.multipleFaceFrames += 1
      state.noFaceFrames = 0

      setProctorStatus("multiple-faces")

      // Require several consecutive frames before logging.
      if (state.multipleFaceFrames === 4) {
        await recordSecurityEvent("MULTIPLE_FACES")
        state.lastStableState = "multiple-faces"
      }
    }
  }

  // Continuously check the student's face while the exam is running.
  useEffect(() => {
    if (
      !examStarted ||
      !faceDetectorRef.current ||
      !cameraDetectionVideoRef.current
    ) {
      return
    }

    monitorFaceDuringExam()

    faceDetectionTimerRef.current =
      setInterval(() => {
        monitorFaceDuringExam()
      }, 300)

    return () => {
      if (faceDetectionTimerRef.current) {
        clearInterval(faceDetectionTimerRef.current)
        faceDetectionTimerRef.current = null
      }
    }
  }, [examStarted])

  // ============================================================
  // EXAM FOCUS MONITORING
  // ============================================================

  useEffect(() => {
    if (
      !examStarted ||
      !window.remoteExam
    ) {
      return
    }

    const handleFocusLost = async () => {
      setFocusViolations(
        (previous) => previous + 1
      )

      setFocusWarning(true)

      // Wait for the server to record the violation before
      // Electron restores the examination window focus.
      await recordSecurityEvent("FOCUS_LOST")

      if (window.remoteExam) {
        await window.remoteExam.restoreFocus()
      }
    }

    const handleFocusRestored = async () => {
      // Record the return to the examination window immediately.
      await recordSecurityEvent("FOCUS_RESTORED")
    }

    const removeFocusLost =
      window.remoteExam.onFocusLost(
        handleFocusLost
      )

    const removeFocusRestored =
      window.remoteExam.onFocusRestored(
        handleFocusRestored
      )

    return () => {
      if (removeFocusLost) {
        removeFocusLost()
      }

      if (removeFocusRestored) {
        removeFocusRestored()
      }
    }
  }, [examStarted, attemptId, selectedExam, token])

  // ============================================================
  // LOGOUT
  // ============================================================

  async function handleLogout() {
    stopCamera()

    if (window.remoteExam) {
      await window.remoteExam.exitFullscreen()
    }

    localStorage.removeItem(
      "remoteExamToken"
    )

    localStorage.removeItem(
      "remoteExamStudent"
    )

    setToken("")
    setLoggedIn(false)
    setStudentId("")
    setPassword("")
    setStudentName("")
    setUserRole("")

    setExams([])
    setSelectedExam(null)
    setQuestions([])
    setAttemptId(null)
    setExamStarted(false)
    setExamFinished(false)
    setResult(null)
    setFocusViolations(0)
    setFocusWarning(false)

    setAdminStats(null)
    setAdminExams([])
    setAdminStudents([])
    setAdminResults([])
  }

  // ============================================================
  // OFFLINE / ANSWER RECOVERY
  // ============================================================

  function getDraftKey(id = attemptId) {
    return id
      ? `remoteExamAnswers_${id}`
      : null
  }

  function persistAnswers(nextAnswers, id = attemptId) {
    const key = getDraftKey(id)
    if (!key) return

    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          answers: nextAnswers,
          savedAt: new Date().toISOString()
        })
      )
      setAnswerSyncStatus(isOnline ? "saved" : "offline")
    } catch (err) {
      console.error("Unable to save local answers:", err)
      setAnswerSyncStatus("error")
    }
  }

  function restoreLocalAnswers(id, serverAnswers = {}) {
    let restored = { ...(serverAnswers || {}) }
    const key = getDraftKey(id)
    if (!key) return restored

    try {
      const raw = localStorage.getItem(key)
      if (raw) {
        const draft = JSON.parse(raw)
        if (draft && draft.answers) {
          restored = { ...restored, ...draft.answers }
        }
      }
    } catch (err) {
      console.warn("Unable to restore local answers:", err)
    }

    return restored
  }

  function clearLocalAnswers(id = attemptId) {
    const key = getDraftKey(id)
    if (key) localStorage.removeItem(key)
  }

  async function syncAnswers() {
    if (!examStarted || !attemptId || !selectedExam || !isOnline) return

    try {
      setAnswerSyncStatus("syncing")
      await apiRequest(
        `/exams/${selectedExam.id}/attempts/${attemptId}/answers`,
        {
          method: "PATCH",
          body: JSON.stringify({ answers })
        }
      )
      persistAnswers(answers)
      setAnswerSyncStatus("synced")
    } catch (err) {
      console.warn("Answer sync failed:", err.message)
      setAnswerSyncStatus("offline")
    }
  }

  useEffect(() => {
    if (!examStarted || !attemptId) return
    persistAnswers(answers)
  }, [answers, examStarted, attemptId])

  useEffect(() => {
    if (!examStarted || !attemptId) return

    answerSyncTimerRef.current = window.setInterval(() => {
      syncAnswers()
    }, 5000)

    return () => {
      if (answerSyncTimerRef.current) {
        window.clearInterval(answerSyncTimerRef.current)
        answerSyncTimerRef.current = null
      }
    }
  }, [examStarted, attemptId, selectedExam, isOnline, answers])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      setAnswerSyncStatus("syncing")
      window.setTimeout(() => syncAnswers(), 300)
    }

    const handleOffline = () => {
      setIsOnline(false)
      setAnswerSyncStatus("offline")
    }

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [examStarted, attemptId, selectedExam, answers])

  // ============================================================
  // START EXAM
  // ============================================================

  async function startExam(exam) {
    try {
      setLoading(true)
      setError("")

      // Camera permission is mandatory for every examination.
      // Do not create/start the server-side attempt unless the
      // webcam has been successfully opened.
      const cameraReady = await startCamera()

      if (!cameraReady) {
        setError(
          "Camera access is required to start the examination. Please allow camera access and try again."
        )
        return
      }

      // Initialize the local AI face detector before creating the
      // server-side examination attempt.
      const detectorReady =
        await initializeFaceDetector()

      if (!detectorReady) {
        stopCamera()
        setError(
          "Face detection could not be initialized. Please restart the application and try again."
        )
        return
      }

      // Require exactly one visible face before the exam can begin.
      setFaceDetectionStatus("checking")

      const faceReady =
        await waitForSingleFace(15000)

      if (!faceReady) {
        setLivenessActive(false)
        stopCamera()
        setError(
          "Exactly one face must be clearly visible to the webcam before the examination can start. Please face the camera and try again."
        )
        return
      }

      const livenessVerified =
        await runPreExamLiveness()

      if (!livenessVerified) {
        setError(
          "Liveness verification was not completed. Follow the instructions on screen and try again."
        )
        return
      }

      setLivenessActive(false)

      const startData =
        await apiRequest(
          `/exams/${exam.id}/start`,
          {
            method: "POST"
          }
        )

      const questionData =
        await apiRequest(
          `/exams/${exam.id}/questions`
        )

      const restoredAnswers =
        restoreLocalAnswers(
          startData.attemptId,
          startData.answers || {}
        )

      setSelectedExam(exam)
      setQuestions(questionData)
      setAttemptId(startData.attemptId)
      setAnswers(restoredAnswers)
      setAnswerSyncStatus(navigator.onLine ? "saved" : "offline")
      setCurrentQuestion(0)
      setExamStarted(true)
      setExamFinished(false)
      setFocusViolations(0)
      setFocusWarning(false)
      setSecurityEventCount(0)
      setProctorStatus("normal")

      proctorStateRef.current = {
        noFaceFrames: 0,
        multipleFaceFrames: 0,
        lastStableState: "single",
        cameraDisconnected: false,
        lastEventAt: {}
      }

      const expiry =
        new Date(
          startData.expiresAt
        ).getTime()

      const remaining = Math.max(
        0,
        Math.floor(
          (expiry - Date.now()) / 1000
        )
      )

      setTimeLeft(remaining)

      // Enter native Electron fullscreen for the examination.
      if (window.remoteExam) {
        await window.remoteExam.enterFullscreen()
      }
    } catch (err) {
      if (!examStarted) {
        stopCamera()
      }

      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // TIMER
  // ============================================================

  useEffect(() => {
    if (!examStarted) return

    if (timeLeft <= 0) {
      submitExam(true)
      return
    }

    const timer = setInterval(() => {
      setTimeLeft(
        (previous) =>
          Math.max(0, previous - 1)
      )
    }, 1000)

    return () => clearInterval(timer)
  }, [examStarted, timeLeft])

  // ============================================================
  // SUBMIT EXAM
  // ============================================================

  async function submitExam(auto = false) {
    if (!attemptId || !selectedExam) {
      return
    }

    try {
      setLoading(true)

      const data =
        await apiRequest(
          `/exams/${selectedExam.id}/submit`,
          {
            method: "POST",
            body: JSON.stringify({
              attemptId,
              answers,
              focusViolations
            })
          }
        )

      // Stop the camera as soon as the examination is submitted.
      stopCamera()

      // Leave native Electron fullscreen after submission.
      if (window.remoteExam) {
        await window.remoteExam.exitFullscreen()
      }

      localStorage.removeItem(
        `remoteExamPendingSubmit_${attemptId}`
      )
      clearLocalAnswers(attemptId)
      pendingSubmitRef.current = false

      setResult(data.result)
      setExamStarted(false)
      setExamFinished(true)
      setFocusWarning(false)
    } catch (err) {
      try {
        localStorage.setItem(
          `remoteExamPendingSubmit_${attemptId}`,
          JSON.stringify({
            attemptId,
            examId: selectedExam.id,
            answers,
            focusViolations,
            auto,
            queuedAt: new Date().toISOString()
          })
        )
        pendingSubmitRef.current = true
        setError(
          isOnline
            ? err.message
            : "Connection lost. Your answers are saved locally. Reconnect to submit the examination."
        )
      } catch {
        setError(err.message)
      }
    } finally {
      setLoading(false)
    }
  }

  // Retry a queued final submission after connectivity returns.
  useEffect(() => {
    if (!isOnline || !attemptId || !selectedExam) return

    const key = `remoteExamPendingSubmit_${attemptId}`

    async function retryPendingSubmit() {
      const raw = localStorage.getItem(key)
      if (!raw) return

      try {
        const pending = JSON.parse(raw)
        const data = await apiRequest(
          `/exams/${selectedExam.id}/submit`,
          {
            method: "POST",
            body: JSON.stringify({
              attemptId: pending.attemptId,
              answers: pending.answers || {},
              focusViolations: pending.focusViolations || 0
            })
          }
        )

        localStorage.removeItem(key)
        clearLocalAnswers(attemptId)
        pendingSubmitRef.current = false
        stopCamera()

        if (window.remoteExam) {
          await window.remoteExam.exitFullscreen()
        }

        setResult(data.result)
        setExamStarted(false)
        setExamFinished(true)
        setFocusWarning(false)
        setError("")
      } catch (err) {
        console.warn("Pending submission retry failed:", err.message)
      }
    }

    retryPendingSubmit()
  }, [isOnline, attemptId, selectedExam])

  // ============================================================
  // ANSWER
  // ============================================================

  function selectAnswer(
    questionId,
    answer
  ) {
    setAnswers((previous) => {
      const nextAnswers = {
        ...previous,
        [questionId]: answer
      }
      persistAnswers(nextAnswers)
      return nextAnswers
    })
  }

  function formatTime(seconds) {
    const minutes =
      Math.floor(seconds / 60)

    const remaining =
      seconds % 60

    return `${String(minutes).padStart(
      2,
      "0"
    )}:${String(remaining).padStart(
      2,
      "0"
    )}`
  }

  // ============================================================
  // RETAKE
  // ============================================================

  function retakeExam() {
    setExamFinished(false)
    setResult(null)

    if (selectedExam) {
      startExam(selectedExam)
    }
  }

  // ============================================================
  // CREATE EXAM
  // ============================================================

  async function createExam(event) {
    event.preventDefault()

    try {
      setLoading(true)

      await apiRequest(
        "/admin/exams",
        {
          method: "POST",
          body: JSON.stringify(
            newExam
          )
        }
      )

      setNewExam({
        title: "",
        description: "",
        durationMinutes: 60,
        type: "MCQ"
      })

      setShowCreateExam(false)

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // OPEN QUESTION MANAGER
  // ============================================================

  async function openQuestionManager(exam) {
    try {
      setLoading(true)

      const data =
        await apiRequest(
          `/admin/exams/${exam.id}/questions`
        )

      setSelectedAdminExam(exam)
      setAdminQuestions(data)
      setShowQuestionManager(true)
      setEditingQuestionId(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // ADD QUESTION
  // ============================================================

  async function addQuestion(event) {
    event.preventDefault()

    if (
      !newQuestion.question.trim()
    ) {
      setError(
        "Enter the question."
      )
      return
    }

    if (
      newQuestion.options.some(
        (option) => !option.trim()
      )
    ) {
      setError(
        "Fill all four options."
      )
      return
    }

    if (!newQuestion.answer) {
      setError(
        "Select the correct answer."
      )
      return
    }

    try {
      setLoading(true)

      await apiRequest(
        `/admin/exams/${selectedAdminExam.id}/questions`,
        {
          method: "POST",
          body: JSON.stringify(
            newQuestion
          )
        }
      )

      setNewQuestion({
        question: "",
        options: ["", "", "", ""],
        answer: ""
      })

      await openQuestionManager(
        selectedAdminExam
      )

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // DELETE QUESTION
  // ============================================================

  async function deleteQuestion(
    questionId
  ) {
    if (
      !window.confirm(
        "Delete this question?"
      )
    ) {
      return
    }

    try {
      setLoading(true)

      await apiRequest(
        `/admin/questions/${questionId}`,
        {
          method: "DELETE"
        }
      )

      await openQuestionManager(
        selectedAdminExam
      )

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // EDIT QUESTION
  // ============================================================

  function beginEditQuestion(question) {
    setEditingQuestionId(
      question.id
    )

    setEditQuestion({
      question: question.question,
      options: [...question.options],
      answer: question.answer
    })
  }

  function cancelEditQuestion() {
    setEditingQuestionId(null)
  }

  async function saveQuestion(
    questionId
  ) {
    try {
      setLoading(true)

      await apiRequest(
        `/admin/questions/${questionId}`,
        {
          method: "PATCH",
          body: JSON.stringify(
            editQuestion
          )
        }
      )

      setEditingQuestionId(null)

      await openQuestionManager(
        selectedAdminExam
      )

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // PUBLISH / DISABLE / ENABLE EXAM
  // ============================================================

  async function changeExamStatus(
    exam,
    status
  ) {
    try {
      setLoading(true)

      await apiRequest(
        `/admin/exams/${exam.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status
          })
        }
      )

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function disableExam(exam) {
    if (
      !window.confirm(
        `Disable "${exam.title}"?`
      )
    ) {
      return
    }

    try {
      setLoading(true)

      await apiRequest(
        `/admin/exams/${exam.id}`,
        {
          method: "DELETE"
        }
      )

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // CREATE STUDENT
  // ============================================================

  async function createStudent(event) {
    event.preventDefault()

    try {
      setLoading(true)

      await apiRequest(
        "/admin/students",
        {
          method: "POST",
          body: JSON.stringify(
            newStudent
          )
        }
      )

      setNewStudent({
        id: "",
        name: "",
        email: "",
        password: ""
      })

      setShowCreateStudent(false)

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // STUDENT ACCOUNT STATUS
  // ============================================================

  async function toggleStudent(
    student
  ) {
    try {
      setLoading(true)

      await apiRequest(
        `/admin/students/${student.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({
            active: !student.active
          })
        }
      )

      await loadAdminData()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // RESET PASSWORD
  // ============================================================

  async function resetStudentPassword(
    student
  ) {
    const password =
      window.prompt(
        `Enter new password for ${student.id}:`
      )

    if (!password) return

    try {
      setLoading(true)

      await apiRequest(
        `/admin/students/${student.id}/password`,
        {
          method: "PATCH",
          body: JSON.stringify({
            password
          })
        }
      )

      window.alert(
        "Password reset successfully."
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // RESULT DETAILS
  // ============================================================

  async function openResultDetails(
    resultItem
  ) {
    try {
      setLoading(true)

      const data =
        await apiRequest(
          `/admin/results/${resultItem.id}`
        )

      const rawQuestions = Array.isArray(
        data.questions
      )
        ? data.questions
        : Array.isArray(data.answers)
        ? data.answers
        : []

      const normalizedQuestions =
        rawQuestions.map((item, index) => ({
          id:
            item.id ||
            item.questionId ||
            `question-${index + 1}`,
          question:
            item.question ||
            item.questionText ||
            `Question ${index + 1}`,
          selectedAnswer:
            item.selectedAnswer ??
            item.answer ??
            item.selected ??
            "",
          correctAnswer:
            item.correctAnswer ??
            item.correct ??
            "",
          correct:
            typeof item.correct === "boolean"
              ? item.correct
              : item.isCorrect === true
        }))

      const security =
        data.securityEvents ||
        data.security ||
        {}

      const normalizedEvents =
        Array.isArray(security.events)
          ? security.events
          : []

      const normalizedSecurity = {
        focusViolations: Number(
          data.focusViolations ??
          security.focusViolations ??
          resultItem.focusViolations ??
          0
        ),
        total: Number(
          security.total ??
          security.totalEvents ??
          normalizedEvents.length
        ),
        events: normalizedEvents
      }

      const normalizedResult = {
        ...data,
        exam: data.exam || {
          title:
            data.examTitle ||
            resultItem.examTitle ||
            "Examination"
        },
        student: data.student || {
          name:
            data.studentName ||
            resultItem.studentName ||
            "Unknown Student",
          id:
            data.studentId ||
            resultItem.studentId ||
            ""
        },
        questions: normalizedQuestions,
        securityEvents:
          normalizedSecurity
      }

      setSelectedResult(
        normalizedResult
      )
      setShowResultDetails(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // ============================================================
  // LOGIN PAGE
  // ============================================================

  if (!loggedIn) {
    return (
      <LoginPage
        userId={studentId}
        password={password}
        error={error}
        loading={loading}
        onUserIdChange={setStudentId}
        onPasswordChange={setPassword}
        onSubmit={handleLogin}
      />
    )
  }

  if (false) {
    return (
      <div className="login-page">
        <div className="login-card">
          <div className="login-brand">
            <div className="brand-icon">
              RE
            </div>

            <div>
              <h1>RemoteExam</h1>
              <p>
                Secure Online Examination
              </p>
            </div>
          </div>

          <form
            className="login-form"
            onSubmit={handleLogin}
          >
            <h2>Sign in</h2>

            <p className="login-subtitle">
              Enter your account credentials
            </p>

            {error && (
              <div className="error-message">
                {error}
              </div>
            )}

            <label>
              Student / Admin ID
              <input
                value={studentId}
                onChange={(event) =>
                  setStudentId(
                    event.target.value
                  )
                }
                placeholder="STUDENT001"
                required
              />
            </label>

            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(event) =>
                  setPassword(
                    event.target.value
                  )
                }
                placeholder="Enter password"
                required
              />
            </label>

            <button
              className="primary-button"
              disabled={loading}
            >
              {loading
                ? "Signing in..."
                : "Sign In"}
            </button>
          </form>

          <div className="login-demo">
            <strong>Development accounts</strong>

            <span>
              Student: STUDENT001 / 123456
            </span>

            <span>
              Admin: ADMIN001 / Admin@123
            </span>
          </div>
        </div>
      </div>
    )
  }

  // ============================================================
  // RESULT PAGE
  // ============================================================

  if (
    examFinished &&
    result
  ) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <div>
            <strong>
              RemoteExam
            </strong>
          </div>

          <button
            className="secondary-button"
            onClick={handleLogout}
          >
            Logout
          </button>
        </header>

        <main className="main-content">
          <div className="result-card">
            <div className="result-icon">
              ✓
            </div>

            <h1>
              Examination Completed
            </h1>

            <p>
              {result.examTitle}
            </p>

            <div className="result-score">
              <strong>
                {result.percentage}%
              </strong>

              <span>
                {result.score} /{" "}
                {result.total}
              </span>
            </div>

            <div className="result-meta">
              <div>
                <span>Attempt ID</span>
                <strong>
                  {result.attemptId}
                </strong>
              </div>

              <div>
                <span>Submitted</span>
                <strong>
                  {new Date(
                    result.submittedAt
                  ).toLocaleString()}
                </strong>
              </div>
            </div>

            {result.autoSubmitted && (
              <div className="warning-message">
                This examination was automatically
                submitted because the time expired.
              </div>
            )}

            <div className="result-actions">
              <button
                className="primary-button"
                onClick={() =>
                  setExamFinished(false)
                }
              >
                Back to Dashboard
              </button>

              <button
                className="secondary-button"
                onClick={retakeExam}
              >
                Retake
              </button>
            </div>
          </div>
        </main>
      </div>
    )
  }

  // ============================================================
  // EXAM PAGE
  // ============================================================

  if (
    examStarted &&
    selectedExam &&
    questions.length > 0
  ) {
    const question =
      questions[currentQuestion]

    return (
      <div className="exam-page">
        <header className="exam-header">
          <div>
            <strong>
              {selectedExam.title}
            </strong>

            <span>
              Question{" "}
              {currentQuestion + 1} of{" "}
              {questions.length}
            </span>
          </div>

          <div className="exam-security-status">
            <span>
              Security Events
            </span>

            <strong>
              {focusViolations}
            </strong>
          </div>

          <div className="exam-timer">
            {formatTime(timeLeft)}
          </div>

          <button
            className="danger-button"
            onClick={() => {
              if (
                window.confirm(
                  "Are you sure you want to submit the examination?"
                )
              ) {
                submitExam(false)
              }
            }}
          >
            Submit
          </button>
        </header>

        <main className="exam-layout">
          {!isOnline && (
            <div className="security-warning">
              <strong>⚠ Connection Lost — Exam Continues Safely</strong>
              <span>
                Your answers are being saved locally and will sync automatically when the connection returns.
              </span>
            </div>
          )}

          {isOnline && answerSyncStatus === "syncing" && (
            <div className="security-warning">
              <strong>↻ Synchronizing Answers</strong>
              <span>
                Your latest answers are being synchronized with the examination server.
              </span>
            </div>
          )}

          {focusWarning && (
            <div className="security-warning">
              <strong>
                ⚠ Examination Focus Lost
              </strong>

              <span>
                Leaving the examination window has been
                detected and recorded.
              </span>

              <span>
                Security violations:{" "}
                {focusViolations}
              </span>

              <button
                className="secondary-button"
                onClick={() =>
                  setFocusWarning(false)
                }
              >
                Continue Examination
              </button>
            </div>
          )}

          <section className="question-card">
            <div className="question-number">
              Question {currentQuestion + 1}
            </div>

            <h2>
              {question.question}
            </h2>

            <div className="options-list">
              {question.options.map(
                (option) => (
                  <button
                    key={option}
                    className={
                      answers[
                        question.id
                      ] === option
                        ? "option selected"
                        : "option"
                    }
                    onClick={() =>
                      selectAnswer(
                        question.id,
                        option
                      )
                    }
                  >
                    <span className="option-letter">
                      {String.fromCharCode(
                        65 +
                          question.options.indexOf(
                            option
                          )
                      )}
                    </span>

                    {option}
                  </button>
                )
              )}
            </div>

            <div className="question-navigation">
              <button
                className="secondary-button"
                disabled={
                  currentQuestion === 0
                }
                onClick={() =>
                  setCurrentQuestion(
                    (value) =>
                      value - 1
                  )
                }
              >
                Previous
              </button>

              {currentQuestion <
              questions.length - 1 ? (
                <button
                  className="primary-button"
                  onClick={() =>
                    setCurrentQuestion(
                      (value) =>
                        value + 1
                    )
                  }
                >
                  Next
                </button>
              ) : (
                <button
                  className="primary-button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Submit your examination?"
                      )
                    ) {
                      submitExam(false)
                    }
                  }}
                >
                  Finish Exam
                </button>
              )}
            </div>
          </section>

          <aside className="question-sidebar">
            <div className="ai-proctor-panel">
              <div className="ai-proctor-header">
                <div className="ai-proctor-title">
                  <span className="ai-proctor-title-dot" />
                  LIVE AI PROCTORING
                </div>

                <span className="ai-proctor-live">
                  {examStarted ? "LIVE" : "READY"}
                </span>
              </div>

              {cameraStatus === "ready" ? (
                <div className="ai-proctor-video">
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                  />

                  <div className="ai-proctor-video-badge">
                    ● CAMERA LIVE
                  </div>

                  <div className="ai-proctor-video-light">
                    {lowLightMode
                      ? `LOW LIGHT ${cameraBrightness}`
                      : cameraBrightness
                      ? `LIGHT ${cameraBrightness}`
                      : "LIGHT CHECK"}
                  </div>
                </div>
              ) : (
                <div
                  className="ai-proctor-video"
                  style={{
                    minHeight: "170px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "20px",
                    color: "#94a3b8",
                    fontSize: "12px",
                    textAlign: "center"
                  }}
                >
                  {cameraStatus === "requesting"
                    ? "Requesting camera permission..."
                    : cameraError ||
                      "Camera will start when the examination begins."}
                </div>
              )}

              <div className="ai-proctor-status-list">
                <div className="ai-proctor-status-row">
                  <div className="ai-proctor-status-label">
                    <span
                      className={`ai-proctor-icon ${
                        cameraStatus === "ready"
                          ? "success"
                          : cameraStatus === "error"
                          ? "danger"
                          : "warning"
                      }`}
                    />
                    Camera
                  </div>

                  <span
                    className={`ai-proctor-status-value ${
                      cameraStatus === "ready"
                        ? "success"
                        : cameraStatus === "error"
                        ? "danger"
                        : "warning"
                    }`}
                  >
                    {cameraStatus === "ready"
                      ? "CONNECTED"
                      : cameraStatus === "requesting"
                      ? "REQUESTING"
                      : cameraStatus === "error"
                      ? "DISCONNECTED"
                      : "STANDBY"}
                  </span>
                </div>

                <div className="ai-proctor-status-row">
                  <div className="ai-proctor-status-label">
                    <span
                      className={`ai-proctor-icon ${
                        faceDetectionStatus === "single"
                          ? "success"
                          : faceDetectionStatus === "multiple"
                          ? "danger"
                          : faceDetectionStatus === "none"
                          ? "warning"
                          : "blue"
                      }`}
                    />
                    Face Detection
                  </div>

                  <span
                    className={`ai-proctor-status-value ${
                      faceDetectionStatus === "single"
                        ? "success"
                        : faceDetectionStatus === "multiple"
                        ? "danger"
                        : faceDetectionStatus === "none"
                        ? "warning"
                        : "neutral"
                    }`}
                  >
                    {faceDetectionStatus === "single"
                      ? "1 FACE"
                      : faceDetectionStatus === "multiple"
                      ? `${faceCount} FACES`
                      : faceDetectionStatus === "none"
                      ? "NO FACE"
                      : faceDetectionStatus === "loading" ||
                        faceDetectionStatus === "checking"
                      ? "CHECKING"
                      : faceDetectionStatus === "error"
                      ? "ERROR"
                      : "READY"}
                  </span>
                </div>

                <div className="ai-proctor-status-row">
                  <div className="ai-proctor-status-label">
                    <span
                      className={`ai-proctor-icon ${
                        proctorStatus === "normal"
                          ? "success"
                          : proctorStatus === "no-face"
                          ? "warning"
                          : "danger"
                      }`}
                    />
                    AI Proctoring
                  </div>

                  <span
                    className={`ai-proctor-status-value ${
                      proctorStatus === "normal"
                        ? "success"
                        : proctorStatus === "no-face"
                        ? "warning"
                        : "danger"
                    }`}
                  >
                    {proctorStatus === "normal"
                      ? "MONITORING"
                      : proctorStatus === "no-face"
                      ? "FACE NOT VISIBLE"
                      : proctorStatus === "multiple-faces"
                      ? "MULTIPLE FACES"
                      : proctorStatus === "camera-disconnected"
                      ? "CAMERA ISSUE"
                      : "CHECKING"}
                  </span>
                </div>

                <div className="ai-proctor-status-row">
                  <div className="ai-proctor-status-label">
                    <span
                      className={`ai-proctor-icon ${
                        isOnline ? "success" : "warning"
                      }`}
                    />
                    Network
                  </div>

                  <span
                    className={`ai-proctor-status-value ${
                      isOnline ? "success" : "warning"
                    }`}
                  >
                    {isOnline ? "ONLINE" : "OFFLINE"}
                  </span>
                </div>

                <div className="ai-proctor-status-row">
                  <div className="ai-proctor-status-label">
                    <span
                      className={`ai-proctor-icon ${
                        answerSyncStatus === "offline"
                          ? "warning"
                          : answerSyncStatus === "error"
                          ? "danger"
                          : "blue"
                      }`}
                    />
                    Answer Sync
                  </div>

                  <span
                    className={`ai-proctor-status-value ${
                      answerSyncStatus === "offline"
                        ? "warning"
                        : answerSyncStatus === "error"
                        ? "danger"
                        : "success"
                    }`}
                  >
                    {answerSyncStatus === "synced"
                      ? "SYNCED"
                      : answerSyncStatus === "syncing"
                      ? "SYNCING"
                      : answerSyncStatus === "offline"
                      ? "LOCAL SAVE"
                      : answerSyncStatus === "error"
                      ? "ERROR"
                      : "SAVED"}
                  </span>
                </div>
              </div>

              <div className="ai-proctor-security-summary">
                <div
                  className={`ai-proctor-security-box ${
                    securityEventCount > 0 ? "alert" : ""
                  }`}
                >
                  <span>Security Events</span>
                  <strong>{securityEventCount}</strong>
                </div>

                <div
                  className={`ai-proctor-security-box ${
                    focusViolations > 0 ? "alert" : ""
                  }`}
                >
                  <span>Focus Violations</span>
                  <strong>{focusViolations}</strong>
                </div>
              </div>

              {lowLightMode && (
                <div
                  style={{
                    marginTop: "9px",
                    padding: "9px 10px",
                    borderRadius: "9px",
                    background: "#fff7ed",
                    border: "1px solid #fed7aa",
                    color: "#9a3412",
                    fontSize: "10px",
                    lineHeight: 1.4,
                    fontWeight: 600
                  }}
                >
                  Low-light enhancement active. AI detection is using enhanced camera processing.
                </div>
              )}

              <div className="ai-proctor-footer">
                AI face monitoring is active throughout the examination.
              </div>

              {cameraStatus === "error" && (
                <button
                  type="button"
                  className="secondary-button"
                  style={{
                    width: "100%",
                    marginTop: "10px"
                  }}
                  onClick={startCamera}
                >
                  Retry Camera
                </button>
              )}
            </div>

            <h3>
              Questions
            </h3>

            <div className="question-grid">
              {questions.map(
                (item, index) => (
                  <button
                    key={item.id}
                    className={
                      index ===
                      currentQuestion
                        ? "question-index active"
                        : answers[
                            item.id
                          ]
                        ? "question-index answered"
                        : "question-index"
                    }
                    onClick={() =>
                      setCurrentQuestion(
                        index
                      )
                    }
                  >
                    {index + 1}
                  </button>
                )
              )}
            </div>
          </aside>
        </main>
      </div>
    )
  }

  // ============================================================
  // ADMIN DASHBOARD
  // ============================================================

  if (userRole === "admin") {
    return (
      <AdminPortal
        token={token}
        user={{ id: studentId, name: studentName, role: userRole }}
        onLogout={handleLogout}
      />
    )
  }

  if (userRole === "faculty") {
    return (
      <FacultyPortal
        token={token}
        user={{ id: studentId, name: studentName, role: userRole }}
        onLogout={handleLogout}
      />
    )
  }

  if (userRole === "student") {
    return (
      <StudentPortal
        token={token}
        user={{ id: studentId, name: studentName, role: userRole }}
        onLogout={handleLogout}
      />
    )
  }

  if (false) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <div>
            <strong>
              RemoteExam
            </strong>

            <span className="admin-badge">
              ADMIN
            </span>
          </div>

          <div className="topbar-user">
            <span>
              {studentName ||
                "Administrator"}
            </span>

            <button
              className="secondary-button"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </header>

        <main className="main-content">
          {error && (
            <div className="error-message">
              {error}

              <button
                onClick={() =>
                  setError("")
                }
              >
                ×
              </button>
            </div>
          )}

          <div className="dashboard-heading">
            <div>
              <h1>
                Admin Dashboard
              </h1>

              <p>
                Manage examinations,
                students and results.
              </p>
            </div>
          </div>

          {/* STATS */}

          {adminStats && (
            <div className="admin-stats">
              <div className="stat-card">
                <span>
                  Students
                </span>

                <strong>
                  {adminStats.studentCount}
                </strong>
              </div>

              <div className="stat-card">
                <span>
                  Active Students
                </span>

                <strong>
                  {adminStats.activeStudents}
                </strong>
              </div>

              <div className="stat-card">
                <span>
                  Exams
                </span>

                <strong>
                  {adminStats.examCount}
                </strong>
              </div>

              <div className="stat-card">
                <span>
                  Published
                </span>

                <strong>
                  {adminStats.publishedExams}
                </strong>
              </div>

              <div className="stat-card">
                <span>
                  Results
                </span>

                <strong>
                  {adminStats.resultCount}
                </strong>
              </div>
            </div>
          )}

          {/* EXAMS */}

          <section className="admin-section">
            <div className="admin-section-header">
              <div>
                <h2>
                  Examinations
                </h2>

                <p>
                  Create, edit and manage examinations.
                </p>
              </div>

              <button
                className="primary-button"
                onClick={() =>
                  setShowCreateExam(
                    (value) => !value
                  )
                }
              >
                + Create Exam
              </button>
            </div>

            {showCreateExam && (
              <form
                className="admin-form"
                onSubmit={createExam}
              >
                <div className="admin-form-row">
                  <label>
                    Exam Title
                    <input
                      value={
                        newExam.title
                      }
                      onChange={(event) =>
                        setNewExam(
                          (previous) => ({
                            ...previous,
                            title:
                              event.target
                                .value
                          })
                        )
                      }
                      placeholder="e.g. Data Structures"
                      required
                    />
                  </label>

                  <label>
                    Duration
                    <input
                      type="number"
                      min="1"
                      value={
                        newExam.durationMinutes
                      }
                      onChange={(event) =>
                        setNewExam(
                          (previous) => ({
                            ...previous,
                            durationMinutes:
                              event.target
                                .value
                          })
                        )
                      }
                      required
                    />
                  </label>
                </div>

                <label>
                  Description
                  <textarea
                    rows="3"
                    value={
                      newExam.description
                    }
                    onChange={(event) =>
                      setNewExam(
                        (previous) => ({
                          ...previous,
                          description:
                            event.target.value
                        })
                      )
                    }
                    placeholder="Exam description"
                  />
                </label>

                <div className="admin-form-actions">
                  <button
                    type="submit"
                    className="primary-button"
                  >
                    Create Exam
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() =>
                      setShowCreateExam(false)
                    }
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="admin-list">
              {adminExams.map(
                (exam) => (
                  <div
                    className="admin-exam-row"
                    key={exam.id}
                  >
                    <div>
                      <strong>
                        {exam.title}
                      </strong>

                      <span>
                        {exam.durationMinutes} min
                        {" • "}
                        {exam.type}
                        {" • "}
                        {exam.questionCount} questions
                      </span>

                      <span
                        className={`status-badge ${exam.status}`}
                      >
                        {exam.status}
                      </span>
                    </div>

                    <div className="admin-row-actions">
                      <button
                        className="secondary-button"
                        onClick={() =>
                          openQuestionManager(
                            exam
                          )
                        }
                      >
                        Questions
                      </button>

                      {exam.status ===
                        "draft" && (
                        <button
                          className="primary-button"
                          onClick={() =>
                            changeExamStatus(
                              exam,
                              "published"
                            )
                          }
                        >
                          Publish
                        </button>
                      )}

                      {exam.status ===
                        "published" && (
                        <button
                          className="secondary-button"
                          onClick={() =>
                            changeExamStatus(
                              exam,
                              "draft"
                            )
                          }
                        >
                          Unpublish
                        </button>
                      )}

                      {exam.status ===
                        "disabled" && (
                        <button
                          className="primary-button"
                          onClick={() =>
                            changeExamStatus(
                              exam,
                              "draft"
                            )
                          }
                        >
                          Enable
                        </button>
                      )}

                      {exam.status !==
                        "disabled" && (
                        <button
                          className="danger-button"
                          onClick={() =>
                            disableExam(exam)
                          }
                        >
                          Disable
                        </button>
                      )}
                    </div>
                  </div>
                )
              )}

              {adminExams.length === 0 && (
                <div className="empty-state">
                  No examinations created yet.
                </div>
              )}
            </div>
          </section>

          {/* STUDENTS */}

          <section className="admin-section">
            <div className="admin-section-header">
              <div>
                <h2>
                  Students
                </h2>

                <p>
                  Manage registered student accounts.
                </p>
              </div>

              <button
                className="primary-button"
                onClick={() =>
                  setShowCreateStudent(
                    (value) => !value
                  )
                }
              >
                + Add Student
              </button>
            </div>

            {showCreateStudent && (
              <form
                className="admin-form"
                onSubmit={createStudent}
              >
                <div className="admin-form-row">
                  <label>
                    Student ID
                    <input
                      value={
                        newStudent.id
                      }
                      onChange={(event) =>
                        setNewStudent(
                          (previous) => ({
                            ...previous,
                            id:
                              event.target
                                .value
                          })
                        )
                      }
                      placeholder="STUDENT002"
                      required
                    />
                  </label>

                  <label>
                    Student Name
                    <input
                      value={
                        newStudent.name
                      }
                      onChange={(event) =>
                        setNewStudent(
                          (previous) => ({
                            ...previous,
                            name:
                              event.target
                                .value
                          })
                        )
                      }
                      placeholder="Student Name"
                      required
                    />
                  </label>
                </div>

                <div className="admin-form-row">
                  <label>
                    Email
                    <input
                      type="email"
                      value={
                        newStudent.email
                      }
                      onChange={(event) =>
                        setNewStudent(
                          (previous) => ({
                            ...previous,
                            email:
                              event.target
                                .value
                          })
                        )
                      }
                      placeholder="student@example.com"
                    />
                  </label>

                  <label>
                    Initial Password
                    <input
                      type="password"
                      value={
                        newStudent.password
                      }
                      onChange={(event) =>
                        setNewStudent(
                          (previous) => ({
                            ...previous,
                            password:
                              event.target
                                .value
                          })
                        )
                      }
                      placeholder="Minimum 6 characters"
                      minLength="6"
                      required
                    />
                  </label>
                </div>

                <div className="admin-form-actions">
                  <button
                    className="primary-button"
                    type="submit"
                  >
                    Create Student
                  </button>

                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() =>
                      setShowCreateStudent(false)
                    }
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="student-table-wrapper">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>
                      Student ID
                    </th>

                    <th>
                      Name
                    </th>

                    <th>
                      Email
                    </th>

                    <th>
                      Status
                    </th>

                    <th>
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {adminStudents.map(
                    (student) => (
                      <tr
                        key={student.id}
                      >
                        <td>
                          <strong>
                            {student.id}
                          </strong>
                        </td>

                        <td>
                          {student.name}
                        </td>

                        <td>
                          {student.email ||
                            "—"}
                        </td>

                        <td>
                          <span
                            className={
                              student.active
                                ? "status-badge active"
                                : "status-badge disabled"
                            }
                          >
                            {student.active
                              ? "Active"
                              : "Disabled"}
                          </span>
                        </td>

                        <td>
                          <div className="table-actions">
                            <button
                              className="secondary-button"
                              onClick={() =>
                                resetStudentPassword(
                                  student
                                )
                              }
                            >
                              Reset Password
                            </button>

                            <button
                              className={
                                student.active
                                  ? "danger-button"
                                  : "primary-button"
                              }
                              onClick={() =>
                                toggleStudent(
                                  student
                                )
                              }
                            >
                              {student.active
                                ? "Disable"
                                : "Enable"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>

              {adminStudents.length ===
                0 && (
                <div className="empty-state">
                  No student accounts found.
                </div>
              )}
            </div>
          </section>

          {/* RESULTS */}

          <section className="admin-section">
            <div className="admin-section-header">
              <div>
                <h2>
                  Examination Results
                </h2>

                <p>
                  Review submitted examination attempts.
                </p>
              </div>
            </div>

            <div className="admin-list">
              {adminResults.map(
                (item) => (
                  <div
                    className="admin-result-row"
                    key={item.id}
                  >
                    <div>
                      <strong>
                        {item.studentName}
                      </strong>

                      <span>
                        {item.studentId}
                        {" • "}
                        {item.examTitle}
                      </span>

                      <span>
                        {new Date(
                          item.submittedAt
                        ).toLocaleString()}
                      </span>
                    </div>

                    <div className="result-row-right">
                      <strong>
                        {item.percentage}%
                      </strong>

                      <span>
                        {item.score} /{" "}
                        {item.total}
                      </span>

                      <button
                        className="secondary-button"
                        onClick={() =>
                          openResultDetails(
                            item
                          )
                        }
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                )
              )}

              {adminResults.length ===
                0 && (
                <div className="empty-state">
                  No examination results yet.
                </div>
              )}
            </div>
          </section>
        </main>

        {/* QUESTION MODAL */}

        {showQuestionManager &&
          selectedAdminExam && (
            <div className="modal-overlay">
              <div className="modal large-modal">
                <div className="modal-header">
                  <div>
                    <h2>
                      {selectedAdminExam.title}
                    </h2>

                    <p>
                      Question Management
                    </p>
                  </div>

                  <button
                    className="modal-close"
                    onClick={() =>
                      setShowQuestionManager(
                        false
                      )
                    }
                  >
                    ×
                  </button>
                </div>

                <form
                  className="question-create-form"
                  onSubmit={addQuestion}
                >
                  <h3>
                    Add Question
                  </h3>

                  <textarea
                    value={
                      newQuestion.question
                    }
                    onChange={(event) =>
                      setNewQuestion(
                        (previous) => ({
                          ...previous,
                          question:
                            event.target.value
                        })
                      )
                    }
                    placeholder="Enter question"
                    rows="3"
                    required
                  />

                  {newQuestion.options.map(
                    (option, index) => (
                      <input
                        key={index}
                        value={option}
                        onChange={(event) => {
                          const options = [
                            ...newQuestion.options
                          ]

                          options[index] =
                            event.target.value

                          setNewQuestion(
                            (previous) => ({
                              ...previous,
                              options
                            })
                          )
                        }}
                        placeholder={`Option ${
                          index + 1
                        }`}
                        required
                      />
                    )
                  )}

                  <select
                    value={
                      newQuestion.answer
                    }
                    onChange={(event) =>
                      setNewQuestion(
                        (previous) => ({
                          ...previous,
                          answer:
                            event.target.value
                        })
                      )
                    }
                    required
                  >
                    <option value="">
                      Select Correct Answer
                    </option>

                    {newQuestion.options
                      .filter(
                        (option) =>
                          option.trim()
                      )
                      .map(
                        (option) => (
                          <option
                            key={option}
                            value={option}
                          >
                            {option}
                          </option>
                        )
                      )}
                  </select>

                  <button
                    className="primary-button"
                    type="submit"
                  >
                    Add Question
                  </button>
                </form>

                <div className="question-manager-list">
                  <h3>
                    Existing Questions (
                    {
                      adminQuestions.length
                    }
                    )
                  </h3>

                  {adminQuestions.map(
                    (
                      question,
                      index
                    ) => (
                      <div
                        className="managed-question"
                        key={question.id}
                      >
                        {editingQuestionId ===
                        question.id ? (
                          <div className="edit-question-form">
                            <textarea
                              value={
                                editQuestion.question
                              }
                              onChange={(event) =>
                                setEditQuestion(
                                  (
                                    previous
                                  ) => ({
                                    ...previous,
                                    question:
                                      event
                                        .target
                                        .value
                                  })
                                )
                              }
                              rows="3"
                            />

                            {editQuestion.options.map(
                              (
                                option,
                                optionIndex
                              ) => (
                                <input
                                  key={
                                    optionIndex
                                  }
                                  value={
                                    option
                                  }
                                  onChange={(
                                    event
                                  ) => {
                                    const options =
                                      [
                                        ...editQuestion.options
                                      ]

                                    options[
                                      optionIndex
                                    ] =
                                      event
                                        .target
                                        .value

                                    setEditQuestion(
                                      (
                                        previous
                                      ) => ({
                                        ...previous,
                                        options
                                      })
                                    )
                                  }}
                                />
                              )
                            )}

                            <select
                              value={
                                editQuestion.answer
                              }
                              onChange={(
                                event
                              ) =>
                                setEditQuestion(
                                  (
                                    previous
                                  ) => ({
                                    ...previous,
                                    answer:
                                      event
                                        .target
                                        .value
                                  })
                                )
                              }
                            >
                              {editQuestion.options.map(
                                (
                                  option
                                ) => (
                                  <option
                                    key={
                                      option
                                    }
                                    value={
                                      option
                                    }
                                  >
                                    {option}
                                  </option>
                                )
                              )}
                            </select>

                            <div className="table-actions">
                              <button
                                className="primary-button"
                                onClick={() =>
                                  saveQuestion(
                                    question.id
                                  )
                                }
                              >
                                Save
                              </button>

                              <button
                                className="secondary-button"
                                onClick={
                                  cancelEditQuestion
                                }
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div>
                              <strong>
                                Q{index + 1}.{" "}
                                {
                                  question.question
                                }
                              </strong>

                              <div className="question-options-preview">
                                {question.options.map(
                                  (
                                    option
                                  ) => (
                                    <span
                                      key={
                                        option
                                      }
                                      className={
                                        option ===
                                        question.answer
                                          ? "correct-option"
                                          : ""
                                      }
                                    >
                                      {option}
                                    </span>
                                  )
                                )}
                              </div>
                            </div>

                            <div className="table-actions">
                              <button
                                className="secondary-button"
                                onClick={() =>
                                  beginEditQuestion(
                                    question
                                  )
                                }
                              >
                                Edit
                              </button>

                              <button
                                className="danger-button"
                                onClick={() =>
                                  deleteQuestion(
                                    question.id
                                  )
                                }
                              >
                                Delete
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

        {/* RESULT MODAL */}

        {showResultDetails &&
          selectedResult && (
            <div className="modal-overlay">
              <div className="modal large-modal">
                <div className="modal-header">
                  <div>
                    <h2>
                      Examination Result
                    </h2>

                    <p>
                      {
                        selectedResult.exam
                          .title
                      }
                    </p>
                  </div>

                  <button
                    className="modal-close"
                    onClick={() =>
                      setShowResultDetails(
                        false
                      )
                    }
                  >
                    ×
                  </button>
                </div>

                <div className="result-detail-summary">
                  <div>
                    <span>
                      Student
                    </span>

                    <strong>
                      {
                        selectedResult
                          .student.name
                      }
                    </strong>

                    <small>
                      {
                        selectedResult
                          .student.id
                      }
                    </small>
                  </div>

                  <div>
                    <span>
                      Score
                    </span>

                    <strong>
                      {
                        selectedResult
                          .percentage
                      }%
                    </strong>

                    <small>
                      {
                        selectedResult.score
                      }{" "}
                      /{" "}
                      {
                        selectedResult.total
                      }
                    </small>
                  </div>
                </div>

                <div
                  className="result-detail-security"
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(2, minmax(0, 1fr))",
                    gap: "12px",
                    margin: "20px 0",
                    padding: "16px",
                    border: "1px solid #dbe3ef",
                    borderRadius: "14px",
                    background: "#f8fafc"
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px"
                    }}
                  >
                    <span
                      style={{
                        fontSize: "13px",
                        color: "#64748b"
                      }}
                    >
                      Focus Violations
                    </span>
                    <strong
                      style={{
                        fontSize: "24px",
                        color:
                          Number(
                            selectedResult
                              .securityEvents
                              ?.focusViolations ??
                              0
                          ) > 0
                            ? "#dc2626"
                            : "#0f172a"
                      }}
                    >
                      {Number(
                        selectedResult
                          .securityEvents
                          ?.focusViolations ??
                          0
                      )}
                    </strong>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px"
                    }}
                  >
                    <span
                      style={{
                        fontSize: "13px",
                        color: "#64748b"
                      }}
                    >
                      Total Security Events
                    </span>
                    <strong
                      style={{
                        fontSize: "24px",
                        color: "#0f172a"
                      }}
                    >
                      {Number(
                        selectedResult
                          .securityEvents
                          ?.total ??
                          0
                      )}
                    </strong>
                  </div>
                </div>

                <div
                  style={{
                    marginBottom: "24px"
                  }}
                >
                  <h3
                    style={{
                      margin: "0 0 12px",
                      fontSize: "18px"
                    }}
                  >
                    Security Event Timeline
                  </h3>

                  {Array.isArray(
                    selectedResult
                      .securityEvents
                      ?.events
                  ) &&
                  selectedResult.securityEvents.events.length > 0 ? (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px"
                      }}
                    >
                      {selectedResult.securityEvents.events.map(
                        (event, index) => {
                          const lost =
                            event.type ===
                            "FOCUS_LOST"

                          const eventTime =
                            event.occurredAt ||
                            event.recordedAt

                          return (
                            <div
                              key={
                                event.id ||
                                `${event.type}-${index}`
                              }
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent:
                                  "space-between",
                                gap: "12px",
                                padding:
                                  "10px 12px",
                                borderRadius: "10px",
                                background: lost
                                  ? "#fef2f2"
                                  : "#f0fdf4",
                                border: `1px solid ${
                                  lost
                                    ? "#fecaca"
                                    : "#bbf7d0"
                                }`
                              }}
                            >
                              <strong
                                style={{
                                  color: lost
                                    ? "#b91c1c"
                                    : "#15803d"
                                }}
                              >
                                {lost
                                  ? "🔴 Focus Lost"
                                  : "🟢 Focus Restored"}
                              </strong>

                              <span
                                style={{
                                  color: "#475569",
                                  fontSize: "13px"
                                }}
                              >
                                {eventTime
                                  ? new Date(
                                      eventTime
                                    ).toLocaleString()
                                  : "Time unavailable"}
                              </span>
                            </div>
                          )
                        }
                      )}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: "14px",
                        borderRadius: "10px",
                        background: "#f8fafc",
                        color: "#64748b",
                        fontSize: "14px"
                      }}
                    >
                      No security events were recorded for this attempt.
                    </div>
                  )}
                </div>

                <div className="detailed-result-list">
                  {selectedResult.questions.map(
                    (
                      question,
                      index
                    ) => (
                      <div
                        className={
                          question.correct
                            ? "detail-question correct"
                            : "detail-question incorrect"
                        }
                        key={
                          question.id
                        }
                      >
                        <strong>
                          Q{index + 1}.{" "}
                          {
                            question.question
                          }
                        </strong>

                        <span>
                          Selected:{" "}
                          {question.selectedAnswer ||
                            "Not answered"}
                        </span>

                        <span>
                          Correct:{" "}
                          {
                            question.correctAnswer
                          }
                        </span>

                        <b>
                          {question.correct
                            ? "Correct"
                            : "Incorrect"}
                        </b>
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>
          )}
      </div>
    )
  }

  // ============================================================
  // STUDENT DASHBOARD
  // ============================================================

  if (livenessActive) {
    return (
      <div
        className="app-shell"
        style={{
          minHeight: "100vh",
          background: "#f5f7fb"
        }}
      >
        <header className="topbar">
          <div>
            <strong>RemoteExam</strong>
          </div>
          <div className="topbar-user">
            <span>{studentName}</span>
          </div>
        </header>

        <main
          className="main-content"
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            minHeight: "calc(100vh - 80px)"
          }}
        >
          <section
            style={{
              width: "min(900px, 100%)",
              background: "white",
              border: "1px solid #dbe3ef",
              borderRadius: "20px",
              padding: "28px",
              boxShadow: "0 12px 35px rgba(15, 23, 42, 0.08)"
            }}
          >
            <div style={{ textAlign: "center", marginBottom: "20px" }}>
              <div
                style={{
                  display: "inline-flex",
                  padding: "7px 12px",
                  borderRadius: "999px",
                  background:
                    livenessPhase === "verified"
                      ? "#dcfce7"
                      : livenessPhase === "error"
                      ? "#fee2e2"
                      : "#eff6ff",
                  color:
                    livenessPhase === "verified"
                      ? "#166534"
                      : livenessPhase === "error"
                      ? "#991b1b"
                      : "#1d4ed8",
                  fontWeight: 800,
                  fontSize: "12px"
                }}
              >
                {livenessPhase === "verified"
                  ? "LIVENESS VERIFIED"
                  : livenessPhase === "error"
                  ? "VERIFICATION FAILED"
                  : "LIVE IDENTITY CHECK"}
              </div>

              <h1 style={{ margin: "14px 0 6px" }}>
                Verify that you are present
              </h1>

              <p
                style={{
                  margin: 0,
                  color: "#64748b",
                  fontSize: "14px"
                }}
              >
                Follow the movement instruction below. Keep your face visible throughout the check.
              </p>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1.25fr) minmax(260px, 0.75fr)",
                gap: "24px",
                alignItems: "center"
              }}
            >
              <div
                style={{
                  position: "relative",
                  background: "#0f172a",
                  borderRadius: "16px",
                  overflow: "hidden",
                  minHeight: "360px"
                }}
              >
                <video
                  ref={livenessVideoRef}
                  autoPlay
                  muted
                  playsInline
                  style={{
                    display: "block",
                    width: "100%",
                    height: "100%",
                    minHeight: "360px",
                    objectFit: "cover",
                    transform: "scaleX(-1)"
                  }}
                />

                <div
                  style={{
                    position: "absolute",
                    top: "14px",
                    left: "14px",
                    padding: "7px 10px",
                    borderRadius: "999px",
                    background: "rgba(15,23,42,0.78)",
                    color: "white",
                    fontSize: "12px",
                    fontWeight: 700
                  }}
                >
                  ● CAMERA LIVE
                </div>

                <div
                  style={{
                    position: "absolute",
                    top: "14px",
                    right: "14px",
                    padding: "7px 10px",
                    borderRadius: "999px",
                    background: lowLightMode
                      ? "rgba(154,52,18,0.88)"
                      : "rgba(15,23,42,0.78)",
                    color: "white",
                    fontSize: "11px",
                    fontWeight: 700
                  }}
                >
                  {lowLightMode
                    ? `LOW LIGHT ${cameraBrightness}`
                    : cameraBrightness
                    ? `LIGHT ${cameraBrightness}`
                    : "LIGHT CHECK"}
                </div>
              </div>

              <div>
                <div
                  style={{
                    padding: "18px",
                    borderRadius: "16px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0"
                  }}
                >
                  <div
                    style={{
                      color: "#64748b",
                      fontSize: "12px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em"
                    }}
                  >
                    Current instruction
                  </div>

                  <div
                    style={{
                      marginTop: "10px",
                      fontSize: "18px",
                      lineHeight: 1.4,
                      fontWeight: 800,
                      color: "#0f172a"
                    }}
                  >
                    {livenessMessage}
                  </div>

                  {lowLightMode && (
                    <div
                      style={{
                        marginTop: "12px",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        background: "#fff7ed",
                        border: "1px solid #fed7aa",
                        color: "#9a3412",
                        fontSize: "12px",
                        lineHeight: 1.5,
                        fontWeight: 600
                      }}
                    >
                      Low-light mode is active. The camera image is being
                      enhanced for detection. For the most reliable check,
                      keep a light source in front of your face.
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: "20px",
                      height: "9px",
                      borderRadius: "999px",
                      background: "#e2e8f0",
                      overflow: "hidden"
                    }}
                  >
                    <div
                      style={{
                        width: `${livenessProgress}%`,
                        height: "100%",
                        background: "#2563eb",
                        transition: "width 180ms ease"
                      }}
                    />
                  </div>

                  <div
                    style={{
                      marginTop: "8px",
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "12px",
                      color: "#64748b"
                    }}
                  >
                    <span>Face detected</span>
                    <strong>{livenessProgress}%</strong>
                  </div>

                  {livenessError && (
                    <div
                      style={{
                        marginTop: "16px",
                        padding: "11px",
                        borderRadius: "10px",
                        background: "#fef2f2",
                        color: "#b91c1c",
                        fontSize: "12px",
                        lineHeight: 1.45
                      }}
                    >
                      {livenessError}
                    </div>
                  )}

                  {livenessPhase === "error" && (
                    <button
                      type="button"
                      className="primary-button"
                      style={{ width: "100%", marginTop: "14px" }}
                      onClick={() => {
                        setError("")
                        setLivenessError("")
                        setLivenessPhase("center")
                        setLivenessProgress(0)
                        runPreExamLiveness()
                      }}
                    >
                      Try Liveness Check Again
                    </button>
                  )}
                </div>

                <p
                  style={{
                    margin: "14px 0 0",
                    color: "#64748b",
                    fontSize: "12px",
                    lineHeight: 1.5
                  }}
                >
                  Keep the camera at eye level and make slow, natural movements.
                </p>
              </div>
            </div>
          </section>
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <strong>
            RemoteExam
          </strong>
        </div>

        <div className="topbar-user">
          <span>
            {studentName}
          </span>

          <button
            className="secondary-button"
            onClick={handleLogout}
          >
            Logout
          </button>
        </div>
      </header>

      <main className="main-content">
        {error && (
          <div className="error-message">
            {error}

            <button
              onClick={() =>
                setError("")
              }
            >
              ×
            </button>
          </div>
        )}

        <div className="dashboard-heading">
          <div>
            <h1>
              Welcome, {studentName}
            </h1>

            <p>
              Select an examination to begin. Active attempts are automatically available for secure recovery after an app restart.
            </p>
          </div>

          <button
            className="secondary-button"
            onClick={() => loadExams(token)}
            disabled={loading}
          >
            {loading
              ? "Refreshing..."
              : "Refresh Exams"}
          </button>
        </div>

        <section className="exam-list">
          {exams.map(
            (exam) => (
              <div
                className="exam-card"
                key={exam.id}
              >
                <div>
                  <h2>
                    {exam.title}
                  </h2>

                  <p>
                    {exam.description}
                  </p>

                  <div className="exam-meta">
                    <span>
                      {exam.durationMinutes} min
                    </span>

                    <span>
                      {exam.type}
                    </span>

                    <span>
                      {exam.questionCount} questions
                    </span>
                  </div>
                </div>

                <button
                  className="primary-button"
                  onClick={() =>
                    startExam(exam)
                  }
                  disabled={loading}
                >
                  {activeAttempts[exam.id]
                    ? "Resume Exam"
                    : "Start Exam"}
                </button>

                {activeAttempts[exam.id] && (
                  <p
                    style={{
                      marginTop: "8px",
                      fontSize: "12px",
                      color: "#b45309"
                    }}
                  >
                    Active attempt found. Your saved answers will be restored after camera and liveness verification.
                  </p>
                )}
              </div>
            )
          )}

          {exams.length === 0 && (
            <div className="empty-state">
              No published examinations available.
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
export default App