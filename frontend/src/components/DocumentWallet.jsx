import { useCallback, useEffect, useState } from "react"
import { API_BASE } from "../config/api"

const CATEGORIES = [
  { id: "all", label: "All Documents" },
  { id: "identity", label: "Student Identity" },
  { id: "hall_ticket", label: "Hall Tickets" },
  { id: "scorecard", label: "Scorecards" },
  { id: "certificate", label: "Certificates" },
]

export default function DocumentWallet({ token, role }) {
  const [docs, setDocs] = useState([])
  const [category, setCategory] = useState("all")
  const [search, setSearch] = useState("")
  const [previewDoc, setPreviewDoc] = useState(null)
  const [issueForm, setIssueForm] = useState({ docType: "hall_ticket", studentId: "", department: "", examId: "", title: "" })
  const [revokeReason, setRevokeReason] = useState("")
  const [error, setError] = useState("")
  const [info, setInfo] = useState("")

  const loadDocs = useCallback(async () => {
    setError("")
    try {
      const res = await fetch(`${API_BASE}/v3/documents`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Failed to load documents")
      setDocs(data.documents || [])
    } catch (err) {
      setError(err.message)
    }
  }, [token])

  useEffect(() => {
    loadDocs()
  }, [loadDocs])

  const handleIssue = async (e) => {
    e.preventDefault()
    setError("")
    setInfo("")
    try {
      const res = await fetch(`${API_BASE}/v3/admin/documents/issue`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(issueForm),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Issuance failed")
      setInfo(`Issued ${data.issuedCount} document(s) successfully.`)
      setIssueForm({ ...issueForm, title: "" })
      loadDocs()
    } catch (err) {
      setError(err.message)
    }
  }

  const handleRevoke = async (id) => {
    if (!revokeReason.trim()) {
      setError("Please enter a revocation reason.")
      return
    }
    setError("")
    setInfo("")
    try {
      const res = await fetch(`${API_BASE}/v3/admin/documents/${id}/revoke`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: revokeReason }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Revocation failed")
      setInfo("Document revoked.")
      setPreviewDoc(null)
      setRevokeReason("")
      loadDocs()
    } catch (err) {
      setError(err.message)
    }
  }

  const filtered = docs.filter((d) => {
    if (category !== "all" && d.doc_type !== category) return false
    if (search && !`${d.title} ${d.doc_number} ${d.student_name || ""} ${d.student_id}`.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const parseSnapshot = (jsonStr) => {
    try { return JSON.parse(jsonStr || "{}") } catch { return {} }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {error && <div style={{ padding: 10, backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: 6, fontSize: 13 }}>{error}</div>}
      {info && <div style={{ padding: 10, backgroundColor: "#dcfce7", color: "#166534", borderRadius: 6, fontSize: 13 }}>{info}</div>}

      {/* Admin Issuance Form */}
      {role === "admin" && (
        <form onSubmit={handleIssue} style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
          <select value={issueForm.docType} onChange={(e) => setIssueForm({ ...issueForm, docType: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}>
            <option value="hall_ticket">Hall Ticket</option>
            <option value="certificate">Digital Certificate</option>
            <option value="identity">Student Identity</option>
          </select>
          <input required placeholder="Document Title" value={issueForm.title} onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
          <input placeholder="Student ID (or leave blank for Dept)" value={issueForm.studentId} onChange={(e) => setIssueForm({ ...issueForm, studentId: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
          <input placeholder="Department (Bulk)" value={issueForm.department} onChange={(e) => setIssueForm({ ...issueForm, department: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
          <input placeholder="Exam ID (optional)" value={issueForm.examId} onChange={(e) => setIssueForm({ ...issueForm, examId: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
          <button type="submit" style={{ padding: "8px 14px", borderRadius: 6, border: "none", backgroundColor: "#0f2544", color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Issue Document(s)</button>
        </form>
      )}

      {/* Categories & Search */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              style={{
                padding: "6px 12px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                backgroundColor: category === c.id ? "#0f2544" : "#fff",
                color: category === c.id ? "#fff" : "#334155",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search documents..." style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, minWidth: 200 }} />
      </div>

      {/* Document Table */}
      <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ backgroundColor: "#f8fafc", borderBottom: "1px solid #e2e8f0", textAlign: "left" }}>
              <th style={{ padding: 10 }}>Doc #</th>
              <th style={{ padding: 10 }}>Title</th>
              {role === "admin" && <th style={{ padding: 10 }}>Student</th>}
              <th style={{ padding: 10 }}>Version</th>
              <th style={{ padding: 10 }}>Status</th>
              <th style={{ padding: 10 }}>Issued</th>
              <th style={{ padding: 10 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={role === "admin" ? 7 : 6} style={{ padding: 16, textAlign: "center", color: "#64748b" }}>No documents found.</td></tr>
            ) : (
              filtered.map((d) => (
                <tr key={d.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <td style={{ padding: 10 }}><code>{d.doc_number}</code></td>
                  <td style={{ padding: 10, fontWeight: 600, color: "#0f2544" }}>{d.title}</td>
                  {role === "admin" && <td style={{ padding: 10 }}>{d.student_name || d.student_id}</td>}
                  <td style={{ padding: 10 }}>v{d.version || 1}</td>
                  <td style={{ padding: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 6px", borderRadius: 4, backgroundColor: d.status === "Active" ? "#dcfce7" : "#fee2e2", color: d.status === "Active" ? "#166534" : "#991b1b" }}>
                      {d.status}
                    </span>
                  </td>
                  <td style={{ padding: 10, color: "#64748b" }}>{d.issued_at ? new Date(d.issued_at).toLocaleDateString() : "-"}</td>
                  <td style={{ padding: 10 }}>
                    <button type="button" onClick={() => setPreviewDoc(d)} style={{ padding: "5px 10px", borderRadius: 4, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer", fontSize: 12 }}>
                      Preview / Print
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Printable Document Preview */}
      {previewDoc && (() => {
        const snap = parseSnapshot(previewDoc.snapshot_json)
        const st = snap.student || snap
        return (
          <div style={{ backgroundColor: "#fff", border: "2px solid #0f2544", borderRadius: 8, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: 12, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#2563eb", textTransform: "uppercase" }}>RemoteExam Institutional Document</div>
                <h3 style={{ margin: "4px 0 0 0", color: "#0f2544" }}>{previewDoc.title}</h3>
              </div>
              <div style={{ textAlign: "right", fontSize: 12, color: "#475569" }}>
                <div><strong>Doc #:</strong> {previewDoc.doc_number}</div>
                <div><strong>Status:</strong> {previewDoc.status} (v{previewDoc.version || 1})</div>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, fontSize: 13, marginBottom: 14 }}>
              <div><strong>Student:</strong> {previewDoc.student_name || st.name} ({previewDoc.student_id})</div>
              {st.department && <div><strong>Department:</strong> {st.department}</div>}
              {st.semester && <div><strong>Semester:</strong> {st.semester} {st.section ? `• Sec ${st.section}` : ""}</div>}
              {snap.exam?.title && <div><strong>Examination:</strong> {snap.exam.title}</div>}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" onClick={() => window.print()} style={{ padding: "7px 14px", borderRadius: 6, border: "none", backgroundColor: "#0f2544", color: "#fff", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
                Print / Save PDF
              </button>
              {previewDoc.verification_token && (
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/?verify=${previewDoc.verification_token}`
                    navigator.clipboard?.writeText(url)
                    setInfo("Verification link copied to clipboard.")
                  }}
                  style={{ padding: "7px 12px", borderRadius: 6, border: "1px solid #2563eb", backgroundColor: "#eff6ff", color: "#1d4ed8", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                >
                  Copy Verification Link
                </button>
              )}
              {role === "admin" && !previewDoc.isDynamic && previewDoc.status === "Active" && (
                <>
                  <input value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} placeholder="Revocation reason..." style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }} />
                  <button type="button" onClick={() => handleRevoke(previewDoc.id)} style={{ padding: "7px 12px", borderRadius: 6, border: "none", backgroundColor: "#dc2626", color: "#fff", cursor: "pointer", fontSize: 12 }}>
                    Revoke Document
                  </button>
                </>
              )}
              <button type="button" onClick={() => setPreviewDoc(null)} style={{ padding: "7px 12px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer", fontSize: 12 }}>
                Close
              </button>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
