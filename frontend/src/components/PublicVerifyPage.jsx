import { useEffect, useState } from "react"
import { API_BASE } from "../config/api"

export default function PublicVerifyPage({ token }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [fileHashResult, setFileHashResult] = useState("")

  useEffect(() => {
    fetch(`${API_BASE}/v3/verify/${encodeURIComponent(token)}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ j }) => setData(j))
      .catch(() => setData({ valid: false, status: "Error", message: "Unable to reach verification server." }))
      .finally(() => setLoading(false))
  }, [token])

  const handleFileCheck = async (e) => {
    const file = e.target.files?.[0]
    if (!file || !data?.integrityHash) return
    const buf = await file.arrayBuffer()
    const digest = await crypto.subtle.digest("SHA-256", buf)
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("")
    setFileHashResult(hex === data.integrityHash ? "Exact SHA-256 match with issued record." : `File SHA-256 (${hex.slice(0, 12)}...) differs from canonical record hash.`)
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: "system-ui, sans-serif" }}>
      <div style={{ width: "100%", maxWidth: 480, backgroundColor: "#fff", border: "1px solid #cbd5e1", borderRadius: 10, padding: 24 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#2563eb", textTransform: "uppercase", marginBottom: 4 }}>RemoteExam Document Verification</div>
        <h2 style={{ margin: "0 0 16px 0", color: "#0f2544", fontSize: 20 }}>Official Issuance Check</h2>

        {loading ? (
          <p style={{ fontSize: 14, color: "#64748b" }}>Verifying document...</p>
        ) : !data || data.status === "Not Found" ? (
          <div style={{ padding: 12, backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: 6, fontSize: 14 }}>
            <strong>Document Not Found</strong> — This verification token is invalid or does not exist.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
            <div style={{ padding: 10, borderRadius: 6, backgroundColor: data.valid ? "#dcfce7" : "#fee2e2", color: data.valid ? "#166534" : "#991b1b", fontWeight: 700 }}>
              Status: {data.status} {data.valid ? "(Valid)" : ""}
            </div>
            <div><strong>Document #:</strong> <code>{data.docNumber}</code></div>
            <div><strong>Title:</strong> {data.title}</div>
            <div><strong>Holder:</strong> {data.maskedStudent}</div>
            <div><strong>Version:</strong> v{data.version}</div>
            <div><strong>Issued:</strong> {data.issuedAt ? new Date(data.issuedAt).toLocaleString() : "-"}</div>
            {data.revokedReason && <div style={{ color: "#991b1b" }}><strong>Revocation Reason:</strong> {data.revokedReason}</div>}

            <div style={{ marginTop: 8, paddingTop: 12, borderTop: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#0f2544", marginBottom: 6 }}>Optional Local File SHA-256 Check</div>
              <input type="file" onChange={handleFileCheck} style={{ fontSize: 12 }} />
              {fileHashResult && <div style={{ marginTop: 6, fontSize: 12, color: "#334155" }}>{fileHashResult}</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
