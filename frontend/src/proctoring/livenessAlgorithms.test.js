import test from "node:test"
import assert from "node:assert/strict"
import { computeEAR, detectBlinkSequence, estimateHeadPose } from "./livenessAlgorithms.js"

test("Synthetic EAR blink detection", () => {
  const openEye = [
    { x: 0, y: 0 },
    { x: 0.3, y: 0.15 },
    { x: 0.7, y: 0.15 },
    { x: 1, y: 0 },
    { x: 0.7, y: -0.15 },
    { x: 0.3, y: -0.15 },
  ]
  const closedEye = [
    { x: 0, y: 0 },
    { x: 0.3, y: 0.02 },
    { x: 0.7, y: 0.02 },
    { x: 1, y: 0 },
    { x: 0.7, y: -0.02 },
    { x: 0.3, y: -0.02 },
  ]
  const openEAR = computeEAR(openEye)
  const closedEAR = computeEAR(closedEye)
  assert.ok(openEAR > 0.25)
  assert.ok(closedEAR < 0.15)
  assert.equal(detectBlinkSequence([openEAR, closedEAR, openEAR]), true)
  assert.equal(detectBlinkSequence([openEAR, openEAR, openEAR]), false)
})

test("Synthetic head pose estimation", () => {
  const base = {
    leftEye: { x: 0.4, y: 0.4 },
    rightEye: { x: 0.6, y: 0.4 },
    forehead: { x: 0.5, y: 0.2 },
    chin: { x: 0.5, y: 0.8 },
    mirrored: true,
  }
  assert.equal(estimateHeadPose({ ...base, noseTip: { x: 0.5, y: 0.5 } }), "FORWARD")
  assert.equal(estimateHeadPose({ ...base, noseTip: { x: 0.56, y: 0.5 } }), "TURN_LEFT")
  assert.equal(estimateHeadPose({ ...base, noseTip: { x: 0.44, y: 0.5 } }), "TURN_RIGHT")
  assert.equal(estimateHeadPose({ ...base, noseTip: { x: 0.5, y: 0.4 } }), "LOOK_UP")
  assert.equal(estimateHeadPose({ ...base, noseTip: { x: 0.5, y: 0.6 } }), "LOOK_DOWN")
})
