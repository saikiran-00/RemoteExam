const EVENT_METADATA = {
  FACE_ABSENT: {
    classification: "Event requiring human review",
    method: "MediaPipe FaceLandmarker / FaceDetector",
    observedCondition: "No face detected in camera frame",
    alternativeExplanations: ["Student looked down at desk", "Poor room lighting", "Temporary camera occlusion"],
  },
  MULTIPLE_FACES: {
    classification: "Event requiring human review",
    method: "MediaPipe FaceLandmarker / FaceDetector",
    observedCondition: "More than one face detected in camera frame",
    alternativeExplanations: ["Background passerby", "Poster or reflection in room"],
  },
  FOCUS_LOST: {
    classification: "Security-related event",
    method: "Browser / Electron Window Focus Listener",
    observedCondition: "Examination window lost focus or visibility",
    alternativeExplanations: ["OS notification popup", "Accidental Alt+Tab"],
  },
  AUDIO_ACTIVITY: {
    classification: "Monitoring quality issue",
    method: "Web Audio API RMS Threshold",
    observedCondition: "Sustained audio level above configured threshold",
    alternativeExplanations: ["Background street or household noise", "Fan or microphone static"],
  },
}

function explainEvent(ev) {
  const meta = EVENT_METADATA[ev.event_type] || {
    classification: "Technical incident",
    method: "Client Monitoring",
    observedCondition: ev.event_type,
    alternativeExplanations: ["Transient hardware or network condition"],
  }
  const details = JSON.parse(ev.details_json || "{}")
  return {
    eventId: ev.id,
    eventType: ev.event_type,
    attemptId: ev.attempt_id,
    timestamp: ev.created_at,
    durationMs: details.durationMs || 0,
    confidence: details.confidence ?? null,
    classification: meta.classification,
    method: meta.method,
    observedCondition: meta.observedCondition,
    alternativeExplanations: meta.alternativeExplanations,
  }
}

function groupConsecutiveEvents(events, windowMs = 15000) {
  const groups = []
  for (const ev of events) {
    const explained = explainEvent(ev)
    const last = groups[groups.length - 1]
    const evMs = new Date(ev.created_at).getTime()
    if (
      last &&
      last.eventType === explained.eventType &&
      evMs - new Date(last.endTime).getTime() <= windowMs
    ) {
      last.occurrenceCount += 1
      last.endTime = ev.created_at
      last.totalDurationMs += explained.durationMs
    } else {
      groups.push({
        ...explained,
        startTime: ev.created_at,
        endTime: ev.created_at,
        occurrenceCount: 1,
        totalDurationMs: explained.durationMs,
      })
    }
  }
  return groups
}

module.exports = {
  explainEvent,
  groupConsecutiveEvents,
}
