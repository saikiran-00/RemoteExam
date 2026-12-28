import { useCallback, useEffect, useState } from "react"
import { API_BASE } from "../config/api"

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "students", label: "Student Performance" },
  { id: "classes", label: "Class Comparison" },
  { id: "subjects", label: "Subject Analysis" },
  { id: "support", label: "Academic Support" },
]

export default function AcademicIntelligence({ token }) {
  const [data, setData] = useState(null)
  const [tab, setTab] = useState("overview")
  const [department, setDepartment] = useState("")
  const [semester, setSemester] = useState("")
  const [threshold, setThreshold] = useState("50")
  const [error, setError] = useState("")

  const loadData = useCallback(async () => {
    setError("")
    try {
      const qs = new URLSearchParams()
      if (department) qs.set("department", department)
      if (semester) qs.set("semester", semester)
      if (threshold) qs.set("supportThreshold", threshold)
      const res = await fetch(`${API_BASE}/v3/admin/academic-intelligence?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.message || "Failed to load academic intelligence")
      setData(json)
    } catch (err) {
      setError(err.message)
    }
  }, [token, department, semester, threshold])

  useEffect(() => {
    loadData()
  }, [loadData])

  const exportCsv = () => {
    if (!data) return
    const rows = [["Subject", "Assessments", "Average %", "Pass %"]]
    for (const s of data.subjectPerformance || []) {
      rows.push([s.subject, s.assessments, s.averagePercentage, s.passPercentage])
    }
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "academic-intelligence-report.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  const summary = data?.summary || {}

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {error && <div style={{ padding: 10, backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: 6, fontSize: 13 }}>{error}</div>}

      {/* Internal Tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", borderBottom: "1px solid #e2e8f0", paddingBottom: 10 }}>
        {TABS.map((t) => (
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
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Filter Department (e.g. CSE)" style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
        <input value={semester} onChange={(e) => setSemester(e.target.value)} placeholder="Filter Semester (e.g. 5)" style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: 150 }} />
        <label style={{ fontSize: 12, color: "#475569", display: "flex", alignItems: "center", gap: 6 }}>
          Support Threshold (%):
          <input type="number" min="1" max="100" value={threshold} onChange={(e) => setThreshold(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: 70 }} />
        </label>
        <button type="button" onClick={exportCsv} style={{ padding: "7px 12px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#f8fafc", color: "#0f2544", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
          Export CSV Report
        </button>
      </div>

      {tab === "overview" && data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}><div style={{ fontSize: 22, fontWeight: 700, color: "#0f2544" }}>{summary.totalStudentsAssessed}</div><div style={{ fontSize: 12, color: "#64748b" }}>Students Assessed</div></div>
            <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}><div style={{ fontSize: 22, fontWeight: 700, color: "#0f2544" }}>{summary.totalCompletedAssessments}</div><div style={{ fontSize: 12, color: "#64748b" }}>Completed Assessments</div></div>
            <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}><div style={{ fontSize: 22, fontWeight: 700, color: "#2563eb" }}>{summary.averagePercentage}%</div><div style={{ fontSize: 12, color: "#64748b" }}>Average Percentage</div></div>
            <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}><div style={{ fontSize: 22, fontWeight: 700, color: "#0f2544" }}>{summary.highestPercentage}%</div><div style={{ fontSize: 12, color: "#64748b" }}>Highest Percentage</div></div>
          </div>

          <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
            <h4 style={{ margin: "0 0 10px 0", color: "#0f2544" }}>Statistical Observations</h4>
            {(data.observations || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>No completed assessments match the current filters.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "#334155", display: "flex", flexDirection: "column", gap: 6 }}>
                {data.observations.map((obs, i) => <li key={i}>{obs}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === "subjects" && data && (
        <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
          <h4 style={{ margin: "0 0 12px 0", color: "#0f2544" }}>Subject-wise Performance</h4>
          {(data.subjectPerformance || []).length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>No subject data available.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {data.subjectPerformance.map((s) => (
                <div key={s.subject}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                    <strong>{s.subject} ({s.assessments} attempts)</strong>
                    <span>Avg: {s.averagePercentage}%</span>
                  </div>
                  <div style={{ height: 8, backgroundColor: "#e2e8f0", borderRadius: 4, overflow: "hidden" }}>
                    <div style={{ width: `${s.averagePercentage}%`, height: "100%", backgroundColor: "#2563eb" }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "classes" && data && (
        <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
          <h4 style={{ margin: "0 0 12px 0", color: "#0f2544" }}>Class Comparison</h4>
          {(data.classComparison || []).length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>No class data available.</p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ borderBottom: "1px solid #e2e8f0", textAlign: "left" }}><th style={{ padding: 8 }}>Class</th><th style={{ padding: 8 }}>Sample Size</th><th style={{ padding: 8 }}>Average %</th></tr></thead>
              <tbody>
                {data.classComparison.map((c) => (
                  <tr key={c.className} style={{ borderBottom: "1px solid #f1f5f9" }}><td style={{ padding: 8 }}>{c.className}</td><td style={{ padding: 8 }}>{c.sampleSize}</td><td style={{ padding: 8 }}>{c.averagePercentage}%</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "students" && data && (
        <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
          <h4 style={{ margin: "0 0 12px 0", color: "#0f2544" }}>Student Performance</h4>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ borderBottom: "1px solid #e2e8f0", textAlign: "left" }}><th style={{ padding: 8 }}>Student</th><th style={{ padding: 8 }}>Assessments</th><th style={{ padding: 8 }}>Average %</th><th style={{ padding: 8 }}>Failed</th></tr></thead>
            <tbody>
              {(data.studentPerformance || []).map((st) => (
                <tr key={st.studentId} style={{ borderBottom: "1px solid #f1f5f9" }}><td style={{ padding: 8 }}>{st.studentName} ({st.studentId})</td><td style={{ padding: 8 }}>{st.assessments}</td><td style={{ padding: 8 }}>{st.averagePercentage}%</td><td style={{ padding: 8 }}>{st.failedCount}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "support" && data && (
        <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
          <h4 style={{ margin: "0 0 12px 0", color: "#0f2544" }}>Advisory Academic Support Identification</h4>
          {(data.supportCandidates || []).length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>No students currently below the {summary.supportThreshold}% advisory threshold.</p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ borderBottom: "1px solid #e2e8f0", textAlign: "left" }}><th style={{ padding: 8 }}>Student</th><th style={{ padding: 8 }}>Average %</th><th style={{ padding: 8 }}>Advisory Observation</th></tr></thead>
              <tbody>
                {data.supportCandidates.map((st) => (
                  <tr key={st.studentId} style={{ borderBottom: "1px solid #f1f5f9" }}><td style={{ padding: 8 }}>{st.studentName} ({st.studentId})</td><td style={{ padding: 8 }}>{st.averagePercentage}%</td><td style={{ padding: 8, color: "#b45309" }}>{st.reason}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
