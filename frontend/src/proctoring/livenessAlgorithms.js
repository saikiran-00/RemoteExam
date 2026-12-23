function dist(a, b) {
  const dx = (a.x || 0) - (b.x || 0)
  const dy = (a.y || 0) - (b.y || 0)
  return Math.hypot(dx, dy)
}

/**
 * Computes Eye Aspect Ratio (EAR) from 6 eye landmarks:
 * [outerCorner, upper1, upper2, innerCorner, lower2, lower1]
 */
export function computeEAR(eyePoints) {
  if (!Array.isArray(eyePoints) || eyePoints.length < 6) {
    return 0
  }
  const [p1, p2, p3, p4, p5, p6] = eyePoints
  const vertical1 = dist(p2, p6)
  const vertical2 = dist(p3, p5)
  const horizontal = dist(p1, p4)
  if (horizontal <= 1e-6) return 0
  return (vertical1 + vertical2) / (2 * horizontal)
}

/**
 * Detects a complete open -> closed -> open blink sequence from EAR history.
 */
export function detectBlinkSequence(earHistory, closedThreshold = 0.21) {
  if (!Array.isArray(earHistory) || earHistory.length < 3) {
    return false
  }
  let sawOpenBefore = false
  let sawClosed = false
  for (const ear of earHistory) {
    if (!sawOpenBefore && ear > closedThreshold + 0.03) {
      sawOpenBefore = true
    } else if (sawOpenBefore && !sawClosed && ear <= closedThreshold) {
      sawClosed = true
    } else if (sawClosed && ear > closedThreshold + 0.03) {
      return true
    }
  }
  return false
}

export function computeHeadPoseMetrics({
  noseTip,
  leftEye,
  rightEye,
  forehead,
  chin,
  mirrored = true,
  baseline = null,
  yawThreshold = 0.14,
  pitchThreshold = 0.08,
}) {
  if (!noseTip || !leftEye || !rightEye || !forehead || !chin) {
    return { yaw: 0, pitch: 0, direction: "UNKNOWN" }
  }

  const eyeMidX = (leftEye.x + rightEye.x) / 2
  const eyeSpan = Math.max(1e-5, Math.abs(rightEye.x - leftEye.x))
  const rawYaw = (noseTip.x - eyeMidX) / eyeSpan

  const faceMidY = (forehead.y + chin.y) / 2
  const faceHeight = Math.max(1e-5, Math.abs(chin.y - forehead.y))
  const rawPitch = (noseTip.y - faceMidY) / faceHeight

  const yaw = baseline ? rawYaw - baseline.yaw : rawYaw
  const pitch = baseline ? rawPitch - baseline.pitch : rawPitch

  let direction = "FORWARD"
  if (yaw > yawThreshold) {
    direction = mirrored ? "TURN_LEFT" : "TURN_RIGHT"
  } else if (yaw < -yawThreshold) {
    direction = mirrored ? "TURN_RIGHT" : "TURN_LEFT"
  } else if (pitch < -pitchThreshold) {
    direction = "LOOK_UP"
  } else if (pitch > pitchThreshold) {
    direction = "LOOK_DOWN"
  }

  return {
    yaw: Math.round(yaw * 1000) / 1000,
    pitch: Math.round(pitch * 1000) / 1000,
    direction,
  }
}

/**
 * Estimates coarse head pose direction from facial landmarks.
 * Accounts for mirrored selfie-camera previews by default.
 */
export function estimateHeadPose(params) {
  return computeHeadPoseMetrics(params).direction
}
