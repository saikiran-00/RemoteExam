import { FaceLandmarker, FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision"
import faceDetectorModel from "../assets/blaze_face_short_range.tflite?url"

const LEFT_EYE_IDX = [33, 160, 158, 133, 153, 144]
const RIGHT_EYE_IDX = [362, 385, 387, 263, 373, 380]

export async function createProctoringVisionEngine() {
  const vision = await FilesetResolver.forVisionTasks("./mediapipe/wasm")
  try {
    const landmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: "./mediapipe/models/face_landmarker.task" },
      runningMode: "VIDEO",
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      numFaces: 2,
    })
    return { mode: "FaceLandmarker", instance: landmarker }
  } catch {
    const detector = await FaceDetector.createFromOptions(vision, {
      baseOptions: { modelAssetPath: faceDetectorModel },
      runningMode: "VIDEO",
    })
    return { mode: "FaceDetector", instance: detector }
  }
}

export function extractLandmarkFeatures(engine, videoEl, timestampMs) {
  if (!engine || !videoEl || videoEl.readyState < 2) {
    return { faceCount: 0, positioning: "UNAVAILABLE" }
  }

  if (engine.mode === "FaceLandmarker") {
    const res = engine.instance.detectForVideo(videoEl, timestampMs)
    const faces = res?.faceLandmarks || []
    if (faces.length === 0) return { faceCount: 0, positioning: "NO_FACE" }
    if (faces.length > 1) return { faceCount: faces.length, positioning: "MULTIPLE_FACES" }

    const lm = faces[0]
    const leftEye = LEFT_EYE_IDX.map((i) => lm[i])
    const rightEye = RIGHT_EYE_IDX.map((i) => lm[i])
    const blendshapes = res?.faceBlendshapes?.[0]?.categories || []
    const blinkLeft = blendshapes.find((c) => c.categoryName === "eyeBlinkLeft")?.score ?? null
    const blinkRight = blendshapes.find((c) => c.categoryName === "eyeBlinkRight")?.score ?? null

    return {
      faceCount: 1,
      positioning: "CENTERED",
      leftEye,
      rightEye,
      noseTip: lm[1],
      forehead: lm[10],
      chin: lm[152],
      blinkLeft,
      blinkRight,
    }
  }

  const res = engine.instance.detectForVideo(videoEl, timestampMs)
  const detections = res?.detections || []
  if (detections.length === 0) return { faceCount: 0, positioning: "NO_FACE" }
  if (detections.length > 1) return { faceCount: detections.length, positioning: "MULTIPLE_FACES" }

  const kp = detections[0].keypoints || []
  if (kp.length < 4) return { faceCount: 1, positioning: "POOR_TRACKING" }
  const [rightEyePt, leftEyePt, noseTip, mouth] = kp
  return {
    faceCount: 1,
    positioning: "CENTERED",
    leftEye: [leftEyePt],
    rightEye: [rightEyePt],
    noseTip,
    forehead: { x: (leftEyePt.x + rightEyePt.x) / 2, y: Math.max(0, Math.min(leftEyePt.y, rightEyePt.y) - 0.08) },
    chin: mouth,
    blinkLeft: null,
    blinkRight: null,
  }
}
