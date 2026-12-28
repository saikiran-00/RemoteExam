import { useCallback, useEffect, useState } from "react"
import { API_BASE } from "../config/api"

const TABS = [
  { id: "all", label: "All Requests" },
  { id: "results", label: "Result Approvals" },
  { id: "profile", label: "Profile Corrections" },
  { id: "appeals", label: "Integrity Appeals" },
  { id: "recovery", label: "Examination Recovery" },
  { id: "other", label: "Other Requests" },
]

export default function ApprovalCentre({ token }) {
  const [items, setItems] = useState([])
  const [tab, setTab] = useState("all")
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [selected, setSelected] = useState(null)
  const [adminNote, setAdminNote] = useState("")
  const [error, setError] = useState("")
  const [info, setInfo] = useState("")

  const loadApprovals = useCallback(async () => {
    setError("")
    try {
      const res = await fetch(`${API_BASE}/v3/admin/approvals`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Failed to load approvals")
      setItems(data.items || [])
    } catch (err) {
      setError(err.message)
    }
  }, [token])

  useEffect(() => {
    loadApprovals()
  }, [loadApprovals])

  const filtered = items.filter((item) => {
    if (tab !== "all" && item.category !== tab) return false
    if (statusFilter !== "all" && !String(item.status || "").toLowerCase().includes(statusFilter)) return false
    if (search && !`${item.title} ${item.studentName} ${item.studentId}`.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const runAction = async (url, method, body) => {
    setError("")
    setInfo("")
    try {
      const res = await fetch(`${API_BASE}${url}`, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Action failed")
      setInfo("Decision recorded successfully.")
      setSelected(null)
      setAdminNote("")
      loadApprovals()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {error && <div style={{ padding: 10, backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: 6, fontSize: 13 }}>{error}</div>}
      {info && <div style={{ padding: 10, backgroundColor: "#dcfce7", color: "#166534", borderRadius: 6, fontSize: 13 }}>{info}</div>}

      {/* Internal Category Tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", borderBottom: "1px solid #e2e8f0", paddingBottom: 10 }}>
        {TABS.map((t) => {
          const count = t.id === "all" ? items.length : items.filter((i) => i.category === t.id).length
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                padding: "7px 12px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                backgroundColor: tab === t.id ? "#0f2544" : "#fff",
                color: tab === t.id ? "#fff" : "#334155",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {t.label} ({count})
            </button>
          )
        })}
      </div>

      {/* Search & Status Filter */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student, ID, or request..."
          style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, minWidth: 240 }}
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}>
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="open">Open</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="resolved">Resolved</option>
        </select>
        <button type="button" onClick={loadApprovals} style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer", fontSize: 13 }}>
          Refresh
        </button>
      </div>

      {/* Requests Table */}
      <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ backgroundColor: "#f8fafc", borderBottom: "1px solid #e2e8f0", textAlign: "left" }}>
              <th style={{ padding: 10 }}>Request</th>
              <th style={{ padding: 10 }}>Student</th>
              <th style={{ padding: 10 }}>Category</th>
              <th style={{ padding: 10 }}>Status</th>
              <th style={{ padding: 10 }}>Submitted</th>
              <th style={{ padding: 10 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "#64748b" }}>No matching requests found.</td></tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <td style={{ padding: 10, fontWeight: 600, color: "#0f2544" }}>{item.title}</td>
                  <td style={{ padding: 10 }}>{item.studentName} ({item.studentId})</td>
                  <td style={{ padding: 10, textTransform: "capitalize" }}>{item.category}</td>
                  <td style={{ padding: 10 }}>{item.status}</td>
                  <td style={{ padding: 10, color: "#64748b" }}>{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : "-"}</td>
                  <td style={{ padding: 10 }}>
                    <button type="button" onClick={() => setSelected(item)} style={{ padding: "5px 10px", borderRadius: 4, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer", fontSize: 12 }}>
                      Review
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Request Detail Drawer */}
      {selected && (
        <div style={{ backgroundColor: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h4 style={{ margin: 0, color: "#0f2544" }}>{selected.title}</h4>
            <button type="button" onClick={() => setSelected(null)} style={{ padding: "4px 10px", borderRadius: 4, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer", fontSize: 12 }}>
              Close
            </button>
          </div>
          <div style={{ fontSize: 13, color: "#475569", marginBottom: 10 }}>
            ID: <code>{selected.refId}</code> • Student: <strong>{selected.studentName}</strong> ({selected.studentId}) • Status: <strong>{selected.status}</strong>
          </div>
          {selected.category === "results" && selected.details && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, padding: 10, backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 6, marginBottom: 10, fontSize: 13 }}>
              <div><strong>Marks:</strong> {selected.details.score ?? "-"} / {selected.details.total_marks ?? "-"}</div>
              <div><strong>Percentage:</strong> {selected.details.percentage ?? "-"}%</div>
              {selected.details.grade && <div><strong>Grade:</strong> {selected.details.grade}</div>}
            </div>
          )}
          <input
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
            placeholder="Administrative reason / review note..."
            style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, marginBottom: 10, boxSizing: "border-box" }}
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {selected.category === "results" && (
              <button
                type="button"
                onClick={() => runAction(`/admin/exams/${selected.examId}/publish`, "POST", { published: true })}
                style={{ padding: "7px 12px", borderRadius: 6, border: "none", backgroundColor: "#15803d", color: "#fff", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
              >
                Approve & Publish Exam Results
              </button>
            )}
            {selected.category === "profile" && (
              <>
                <button
                  type="button"
                  onClick={() => runAction(`/v2/admin/profile-corrections/${selected.refId}`, "PATCH", { status: "Approved", reviewNote: adminNote || "Approved via Approval Centre" })}
                  style={{ padding: "7px 12px", borderRadius: 6, border: "none", backgroundColor: "#15803d", color: "#fff", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                >
                  Approve Correction
                </button>
                <button
                  type="button"
                  onClick={() => runAction(`/v2/admin/profile-corrections/${selected.refId}`, "PATCH", { status: "Rejected", reviewNote: adminNote || "Rejected via Approval Centre" })}
                  style={{ padding: "7px 12px", borderRadius: 6, border: "none", backgroundColor: "#dc2626", color: "#fff", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                >
                  Reject Correction
                </button>
              </>
            )}
            {selected.category === "other" && (
              <button
                type="button"
                onClick={() => runAction(`/v3/tickets/${selected.refId}`, "PATCH", { status: "Resolved", adminReply: adminNote || "Resolved via Approval Centre" })}
                style={{ padding: "7px 12px", borderRadius: 6, border: "none", backgroundColor: "#2563eb", color: "#fff", cursor: "pointer", fontSize: 12, fontWeight: 600 }}
              >
                Mark Ticket Resolved
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
