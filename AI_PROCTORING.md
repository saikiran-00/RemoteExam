# RemoteExam — AI Proctoring & Liveness Architecture

## 1. Implemented AI Models & Sources
- **MediaPipe Face Detector (`@mediapipe/tasks-vision` `^1.0.1`):**
  - Model: `frontend/src/assets/blaze_face_short_range.tflite` (bundled locally).
  - WASM: `frontend/public/mediapipe/wasm/*` (bundled locally, no runtime CDN required).
- **Blink & Head Pose Algorithms (`frontend/src/proctoring/livenessAlgorithms.js`):**
  - `computeEAR` & `detectBlinkSequence`: Eye Aspect Ratio (EAR) open -> closed -> open sequence detection.
  - `estimateHeadPose`: Coarse yaw/pitch estimation (`FORWARD`, `TURN_LEFT`, `TURN_RIGHT`, `LOOK_UP`, `LOOK_DOWN`) accounting for mirrored selfie-camera previews.
- **Audio Activity Monitor (`frontend/src/proctoring/useAudioMonitor.js`):**
  - Web Audio API (`AudioContext` + `AnalyserNode`) RMS volume monitoring with configurable threshold and automatic stream cleanup.

## 2. Randomized Active Liveness Workflow
1. Student requests `POST /api/v2/liveness/challenge` -> server generates a randomized sequence of challenges (`BLINK`, `TURN_LEFT`, `TURN_RIGHT`, `LOOK_UP`, `LOOK_DOWN`) with a 2-minute expiration.
2. Student completes challenges in order -> `POST /api/v2/liveness/challenge/:challengeId/verify` validates ownership, expiration, and sequence order, and blocks replay (`409`).

## 3. Centralized Proctoring Event Pipeline
- `POST /api/v2/proctoring/events` validates attempt ownership, enforces `in_progress` status, deduplicates rapid identical events (3s window), and persists to `proctoring_events`.
- `GET /api/faculty/exams/:examId/proctoring` provides faculty-scoped review indicators (`No reviewable events`, `Review recommended`, `Multiple sustained events`).

## 4. Privacy Safeguards & Known Limitations
- No raw video, audio conversations, or biometric images are stored by default.
- Browser-side liveness signals are client-generated and should be treated as reviewable observations, not certified anti-spoofing.
- Physical webcam & Android WebView testing must be performed manually on target devices.
