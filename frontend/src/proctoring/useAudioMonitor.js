import { useEffect, useRef, useState } from "react"

export function useAudioMonitor({ enabled = false, threshold = 0.08, onSustainedAudio }) {
  const [audioLevel, setAudioLevel] = useState(0)
  const [audioStatus, setAudioStatus] = useState("idle")
  const streamRef = useRef(null)
  const ctxRef = useRef(null)
  const timerRef = useRef(null)

  useEffect(() => {
    if (!enabled) {
      return undefined
    }

    let cancelled = false

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        const AudioCtx = window.AudioContext || window.webkitAudioContext
        const ctx = new AudioCtx()
        ctxRef.current = ctx
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        source.connect(analyser)
        const data = new Uint8Array(analyser.frequencyBinCount)
        setAudioStatus("monitoring")

        let aboveCount = 0
        timerRef.current = setInterval(() => {
          analyser.getByteTimeDomainData(data)
          let sum = 0
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128
            sum += v * v
          }
          const rms = Math.sqrt(sum / data.length)
          setAudioLevel(Math.round(rms * 100) / 100)
          if (rms >= threshold) {
            aboveCount += 1
            if (aboveCount >= 4 && typeof onSustainedAudio === "function") {
              aboveCount = 0
              onSustainedAudio(rms)
            }
          } else {
            aboveCount = 0
          }
        }, 500)
      } catch {
        setAudioStatus("unavailable")
      }
    }

    start()

    return () => {
      cancelled = true
      if (timerRef.current) clearInterval(timerRef.current)
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
      if (ctxRef.current) ctxRef.current.close().catch(() => {})
      setAudioStatus("idle")
    }
  }, [enabled, threshold, onSustainedAudio])

  return { audioLevel, audioStatus }
}
