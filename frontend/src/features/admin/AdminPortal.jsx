import { useCallback, useEffect, useState } from "react"
import DashboardLayout from "../../layouts/DashboardLayout"
import AcademicCalendar from "../../components/AcademicCalendar"
import ApprovalCentre from "../../components/ApprovalCentre"
import AcademicIntelligence from "../../components/AcademicIntelligence"
import DocumentWallet from "../../components/DocumentWallet"
import { API_BASE } from "../../config/api"

const NAV_ITEMS = [
  { id: "overview", label: "Overview" },
  { id: "students", label: "Student Management" },
  { id: "scores", label: "Subject-wise Scores" },
  { id: "exams", label: "Examination Management" },
  { id: "calendar", label: "Academic Calendar" },
  { id: "approvals", label: "Approval Centre" },
  { id: "documents", label: "Documents" },
  { id: "faculty", label: "Faculty Management" },
  { id: "academics", label: "Departments & Subjects" },
  { id: "reports", label: "Examination Reports" },
  { id: "audit", label: "Audit Logs" },
  { id: "account", label: "Account Settings" },
]

export default function AdminPortal({ token, user, onLogout }) {
  const [activeTab, setActiveTab] = useState("overview")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  const [overview, setOverview] = useState(null)
  const [users, setUsers] = useState([])
  const [departments, setDepartments] = useState([])
  const [subjects, setSubjects] = useState([])
  const [reports, setReports] = useState([])
  const [openMenuId, setOpenMenuId] = useState(null)
  const [editingExamModal, setEditingExamModal] = useState(null)
  const [updatingScoreModal, setUpdatingScoreModal] = useState(null)
  const [confirmDeleteExam, setConfirmDeleteExam] = useState(null)
  const [showAddStudent, setShowAddStudent] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [importPreview, setImportPreview] = useState(null)
  const [importResult, setImportResult] = useState(null)
  const [importing, setImporting] = useState(false)
  const [scoreFilterExam, setScoreFilterExam] = useState("")
  const [scoreSearch, setScoreSearch] = useState("")
  const [adminExams, setAdminExams] = useState([])
  const [examWizardStep, setExamWizardStep] = useState(1)
  const [newExam, setNewExam] = useState({
    title: "",
    subjectId: "",
    departmentId: "",
    semester: "",
    section: "",
    instructions: "",
    durationMinutes: 60,
    windowPreset: "24h",
    lateStartPolicy: "cutoff_at_end",
    customStart: "",
    customEnd: "",
    passingMarks: 40,
    attemptPolicy: "unlimited",
    maxAttempts: 3,
    scoringPolicy: "latest",
    randomizeQuestions: false,
    shuffleOptions: false,
    questions: [],
    studentIds: [],
    proctoringConfig: { webcamEnabled: true, livenessRequired: true, focusLossMonitoring: true },
  })
  const [manualQ, setManualQ] = useState({
    questionText: "",
    questionType: "MCQ",
    options: ["", "", "", ""],
    correctAnswer: "",
    marks: 1,
  })
  const [assignSearch, setAssignSearch] = useState("")
  const [qImportPreview, setQImportPreview] = useState(null)
  const [examSearch, setExamSearch] = useState("")
  const [examStatusFilter, setExamStatusFilter] = useState("")
  const [adminAccountForm, setAdminAccountForm] = useState({ name: user?.name || "", email: "", currentPassword: "", newPassword: "" })

  // Filters
  const [search, setSearch] = useState("")
  const [filterDept, setFilterDept] = useState("")
  const [filterStatus, setFilterStatus] = useState("")

  // New User Form
  const [newUser, setNewUser] = useState({
    id: "",
    name: "",
    email: "",
    password: "",
    departmentId: "",
  })

  // Department & Subject Forms
  const [newDept, setNewDept] = useState({ name: "", code: "" })
  const [newSubj, setNewSubj] = useState({ name: "", code: "", departmentId: "" })

  const apiFetch = useCallback(
    async (path, options = {}) => {
      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options.headers || {}),
        },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.message || `Request failed (${res.status})`)
      }
      return data
    },
    [token]
  )

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const [ov, depts, subjs, usrs, reps, exms] = await Promise.all([
        apiFetch("/admin/overview"),
        apiFetch("/admin/departments"),
        apiFetch("/admin/subjects"),
        apiFetch("/admin/users"),
        apiFetch("/admin/reports"),
        apiFetch("/admin/exams"),
      ])
      setOverview(ov)
      setDepartments(depts.departments || [])
      setSubjects(subjs.subjects || [])
      setUsers(usrs.users || [])
      setReports(reps.reports || [])
      setAdminExams(exms.exams || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [apiFetch])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  async function handleCreateUser(e, role) {
    e.preventDefault()
    setError("")
    setSuccess("")
    try {
      await apiFetch("/admin/users", {
        method: "POST",
        body: JSON.stringify({ ...newUser, role }),
      })
      setNewUser({ id: "", name: "", email: "", password: "", departmentId: "" })
      await loadAll()
      setSuccess(`${role === "faculty" ? "Faculty" : "Student"} account created.`)
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleToggleStatus(targetUser) {
    setError("")
    const nextStatus = targetUser.status === "active" ? "inactive" : "active"
    try {
      await apiFetch(`/admin/users/${targetUser.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      })
      loadAll()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleCreateDept(e) {
    e.preventDefault()
    setError("")
    setSuccess("")
    try {
      await apiFetch("/admin/departments", {
        method: "POST",
        body: JSON.stringify(newDept),
      })
      setSuccess("Department created.")
      setNewDept({ name: "", code: "" })
      loadAll()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleCreateSubject(e) {
    e.preventDefault()
    setError("")
    setSuccess("")
    try {
      await apiFetch("/admin/subjects", {
        method: "POST",
        body: JSON.stringify(newSubj),
      })
      setSuccess("Subject created.")
      setNewSubj({ name: "", code: "", departmentId: "" })
      loadAll()
    } catch (err) {
      setError(err.message)
    }
  }

  const filteredUsers = (role) =>
    users.filter((u) => {
      if (u.role !== role) return false
      if (filterDept && u.departmentId !== filterDept) return false
      if (filterStatus && u.status !== filterStatus) return false
      if (search) {
        const q = search.toLowerCase()
        return (
          u.id.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          (u.email || "").toLowerCase().includes(q)
        )
      }
      return true
    })

  const pageTitle =
    NAV_ITEMS.find((n) => n.id === activeTab)?.label || "Administrator"

  return (
    <DashboardLayout
      title={pageTitle}
      user={user}
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setActiveTab(tab)
        setError("")
        setSuccess("")
      }}
      onLogout={onLogout}
    >
      {error && <div style={s.alertError}>{error}</div>}
      {success && <div style={s.alertSuccess}>{success}</div>}
      {loading && <div style={s.loading}>Loading data...</div>}

      {activeTab === "documents" && <DocumentWallet token={token} role="admin" />}
      {activeTab === "approvals" && <ApprovalCentre token={token} />}
      {activeTab === "calendar" && <AcademicCalendar token={token} role="admin" />}
      {activeTab === "overview" && overview && (
        <div>
          <div style={{ ...s.card, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <strong style={{ fontSize: 13, color: "#0f2544" }}>Quick Actions</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button type="button" style={s.primaryBtn} onClick={() => setActiveTab("exams")}>Create Examination</button>
              <button type="button" style={s.secondaryBtn} onClick={() => { setActiveTab("students"); setShowAddStudent(true) }}>Register Student</button>
              <button type="button" style={s.secondaryBtn} onClick={() => { setActiveTab("students"); setShowImportModal(true) }}>Import Students</button>
              <button type="button" style={s.secondaryBtn} onClick={() => setActiveTab("reports")}>Approve Results ({overview.stats.pendingResults ?? 0})</button>
              <button type="button" style={s.secondaryBtn} onClick={() => setActiveTab("audit")}>Audit Logs</button>
            </div>
          </div>

          <div style={s.kpiGrid}>
            <KpiCard label="Total Students" value={overview.stats.totalStudents} />
            <KpiCard label="Total Faculty" value={overview.stats.totalFaculty} />
            <KpiCard label="Departments" value={overview.stats.totalDepartments} />
            <KpiCard label="Subjects" value={overview.stats.totalSubjects} />
            <KpiCard label="Total Exams" value={overview.stats.totalExams} />
            <KpiCard label="Completed Attempts" value={overview.stats.completedAttempts} />
            <KpiCard label="Live Attempts" value={overview.stats.activeAttempts ?? 0} />
            <KpiCard label="Pending Results" value={overview.stats.pendingResults ?? 0} />
            <KpiCard label="Pending Corrections" value={overview.stats.pendingCorrections ?? 0} />
            <KpiCard label="Open Tickets" value={overview.stats.pendingTickets ?? 0} />
          </div>

          <div style={s.twoCol}>
            <div style={s.card}>
              <h3 style={s.cardTitle}>Recent Examinations</h3>
              {overview.recentExams.length === 0 ? (
                <p style={s.empty}>No examinations found.</p>
              ) : (
                <table style={s.table}>
                  <thead>
                    <tr>
                      <th style={s.th}>Title</th>
                      <th style={s.th}>Status</th>
                      <th style={s.th}>Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentExams.map((ex) => (
                      <tr key={ex.id}>
                        <td style={s.td}>{ex.title}</td>
                        <td style={s.td}>{ex.status}</td>
                        <td style={s.td}>{ex.duration_minutes} min</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div style={s.card}>
              <h3 style={s.cardTitle}>Recent Audit Logs</h3>
              {overview.recentAuditLogs.length === 0 ? (
                <p style={s.empty}>No audit logs recorded yet.</p>
              ) : (
                <table style={s.table}>
                  <thead>
                    <tr>
                      <th style={s.th}>Actor</th>
                      <th style={s.th}>Action</th>
                      <th style={s.th}>Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td style={s.td}>{log.actor_id || "-"}</td>
                        <td style={s.td}>{log.action}</td>
                        <td style={s.td}>{log.target_id || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {(activeTab === "students" || activeTab === "faculty") && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h3 style={{ margin: 0, color: "#0f2544" }}>
              {activeTab === "faculty" ? "Faculty Directory" : "Student Directory"}
            </h3>
            {activeTab === "students" && (
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" style={s.secondaryBtn} onClick={() => { setShowImportModal(true); setImportPreview(null); setImportResult(null) }}>
                  Import Students (CSV)
                </button>
                <button type="button" style={s.primaryBtn} onClick={() => setShowAddStudent(true)}>
                  + Add Student
                </button>
              </div>
            )}
          </div>

          {activeTab === "students" && showImportModal && (
            <div style={s.card}>
              <h3 style={s.cardTitle}>Bulk Student Registration (CSV)</h3>
              <div style={s.formRow}>
                <button
                  type="button"
                  style={s.secondaryBtn}
                  onClick={() => {
                    const csv = "Student ID,Full Name,Email,Department,Semester,Section,Password\nSTU1001,Sample Student,sample@example.com,CSE,5,A,Pass@1234"
                    const blob = new Blob([csv], { type: "text/csv" })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement("a")
                    a.href = url
                    a.download = "student_import_template.csv"
                    a.click()
                  }}
                >
                  1. Download Template
                </button>
                <input
                  type="file"
                  accept=".csv"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    const text = await file.text()
                    const lines = text.split(/\r?\n/).filter(Boolean)
                    const rows = lines.slice(1).map((line) => {
                      const [id, name, email, department, semester, section, password] = line.split(",").map((c) => c.trim())
                      return { id, name, email, department, semester, section, password }
                    })
                    const preview = await apiFetch("/admin/students/bulk-validate", {
                      method: "POST",
                      body: JSON.stringify({ rows }),
                    })
                    setImportPreview(preview)
                  }}
                />
                <button type="button" style={s.secondaryBtn} onClick={() => setShowImportModal(false)}>
                  Close
                </button>
              </div>
              {importPreview && (
                <div style={{ marginTop: 12 }}>
                  <p style={{ fontSize: 13 }}>
                    Valid: <strong>{importPreview.validCount}</strong> • Invalid: <strong>{importPreview.invalidCount}</strong> • Duplicates: <strong>{importPreview.duplicateCount}</strong>
                  </p>
                  <button
                    type="button"
                    style={s.primaryBtn}
                    disabled={importing || importPreview.validCount === 0}
                    onClick={async () => {
                      setImporting(true)
                      try {
                        const res = await apiFetch("/admin/students/bulk-import", {
                          method: "POST",
                          body: JSON.stringify({ rows: importPreview.rows }),
                        })
                        setImportResult(res)
                        await loadAll()
                      } finally {
                        setImporting(false)
                      }
                    }}
                  >
                    {importing ? "Importing..." : `Confirm Import (${importPreview.validCount} Valid)`}
                  </button>
                </div>
              )}
              {importResult && (
                <div style={{ marginTop: 12 }}>
                  <p style={{ color: "#166534", fontSize: 13 }}>
                    Imported {importResult.importedCount} students successfully.
                  </p>
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() => {
                      const csv = ["Student ID,Name,Temporary Password", ...importResult.credentials.map((c) => `${c.id},${c.name},${c.temporaryPassword}`)].join("\n")
                      const blob = new Blob([csv], { type: "text/csv" })
                      const a = document.createElement("a")
                      a.href = URL.createObjectURL(blob)
                      a.download = "imported_student_credentials.csv"
                      a.click()
                    }}
                  >
                    Download One-Time Credentials
                  </button>
                </div>
              )}
            </div>
          )}

          {(activeTab === "faculty" || showAddStudent) && (
            <div style={s.card}>
              <h3 style={s.cardTitle}>
                Add {activeTab === "faculty" ? "Faculty" : "Student"} Account
              </h3>
              <form
                autoComplete="off"
                onSubmit={async (e) => {
                  await handleCreateUser(e, activeTab === "faculty" ? "faculty" : "student")
                  setShowAddStudent(false)
                }}
                style={s.formRow}
              >
                <input
                  style={s.input}
                  autoComplete="off"
                  name="new-user-id"
                  placeholder={activeTab === "faculty" ? "Faculty ID (e.g. FAC001)" : "Student ID (e.g. STU002)"}
                  value={newUser.id}
                  onChange={(e) => setNewUser({ ...newUser, id: e.target.value })}
                  required
                />
                {activeTab === "students" && (
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() =>
                      setNewUser((u) => ({ ...u, id: `STU${Math.floor(1000 + Math.random() * 9000)}` }))
                    }
                  >
                    Auto ID
                  </button>
                )}
                <input
                  style={s.input}
                  autoComplete="off"
                  name="new-user-name"
                  placeholder="Full Name"
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  required
                />
                <input
                  style={s.input}
                  autoComplete="off"
                  name="new-user-email"
                  placeholder="Email (optional)"
                  type="email"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                />
                <input
                  style={s.input}
                  autoComplete="new-password"
                  name="new-user-password"
                  placeholder="Password (min 6 chars)"
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  required
                />
                {activeTab === "students" && (
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() =>
                      setNewUser((u) => ({ ...u, password: `Pass@${Math.floor(1000 + Math.random() * 9000)}` }))
                    }
                  >
                    Auto Pass
                  </button>
                )}
                <select
                  style={s.input}
                  value={newUser.departmentId}
                  onChange={(e) =>
                    setNewUser({ ...newUser, departmentId: e.target.value })
                  }
                >
                  <option value="">No Department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
                <button type="submit" style={s.primaryBtn}>
                  Create
                </button>
                {activeTab === "students" && (
                  <button type="button" style={s.secondaryBtn} onClick={() => setShowAddStudent(false)}>
                    Cancel
                  </button>
                )}
              </form>
            </div>
          )}

          <div style={s.card}>
            <div style={s.filterBar}>
              <input
                style={s.input}
                placeholder="Search by ID, name, or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                style={s.input}
                value={filterDept}
                onChange={(e) => setFilterDept(e.target.value)}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                style={s.input}
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>ID</th>
                  <th style={s.th}>Name</th>
                  <th style={s.th}>Email</th>
                  <th style={s.th}>Department</th>
                  <th style={s.th}>Status</th>
                  <th style={s.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers(activeTab === "faculty" ? "faculty" : "student").map(
                  (u) => (
                    <tr key={u.id}>
                      <td style={s.td}>{u.id}</td>
                      <td style={s.td}>{u.name}</td>
                      <td style={s.td}>{u.email || "-"}</td>
                      <td style={s.td}>{u.departmentName || "-"}</td>
                      <td style={s.td}>
                        <span
                          style={{
                            ...s.badge,
                            backgroundColor:
                              u.status === "active" ? "#dcfce7" : "#fee2e2",
                            color: u.status === "active" ? "#166534" : "#991b1b",
                          }}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td style={s.td}>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u)}
                          style={s.secondaryBtn}
                        >
                          {u.status === "active" ? "Deactivate" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "scores" && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>Subject-wise Scores</h3>
          <div style={s.filterBar}>
            <input
              style={s.input}
              placeholder="Search student ID or name..."
              value={scoreSearch}
              onChange={(e) => setScoreSearch(e.target.value)}
            />
            <select
              style={s.input}
              value={scoreFilterExam}
              onChange={(e) => setScoreFilterExam(e.target.value)}
            >
              <option value="">All Examinations</option>
              {[...new Set(reports.map((r) => r.exam_title))].map((title) => (
                <option key={title} value={title}>{title}</option>
              ))}
            </select>
            <button type="button" style={s.primaryBtn} onClick={() => window.print()}>
              Print / Save PDF
            </button>
          </div>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Student ID</th>
                <th style={s.th}>Name</th>
                <th style={s.th}>Examination</th>
                <th style={s.th}>Marks</th>
                <th style={s.th}>Percentage</th>
                <th style={s.th}>Result</th>
              </tr>
            </thead>
            <tbody>
              {reports
                .filter((r) => (!scoreFilterExam || r.exam_title === scoreFilterExam))
                .filter((r) => !scoreSearch || r.student_id.toLowerCase().includes(scoreSearch.toLowerCase()) || r.student_name.toLowerCase().includes(scoreSearch.toLowerCase()))
                .map((r) => (
                  <tr key={r.id}>
                    <td style={s.td}>{r.student_id}</td>
                    <td style={s.td}>{r.student_name}</td>
                    <td style={s.td}>{r.exam_title}</td>
                    <td style={s.td}>{r.score} / {r.total_marks}</td>
                    <td style={s.td}>{r.percentage}%</td>
                    <td style={s.td}>{r.status}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmDeleteExam && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(15, 23, 42, 0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 }}>
          <div style={{ width: "100%", maxWidth: 420, backgroundColor: "#fff", borderRadius: 10, padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ margin: 0, color: "#0f2544" }}>Confirm {confirmDeleteExam.attempt_count > 0 ? "Archive" : "Delete"} Examination</h3>
            <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>
              {confirmDeleteExam.attempt_count > 0
                ? `"${confirmDeleteExam.title}" has ${confirmDeleteExam.attempt_count} existing attempt(s) and will be archived to preserve historical records.`
                : `"${confirmDeleteExam.title}" has no attempts and will be permanently deleted/archived.`}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" style={s.secondaryBtn} onClick={() => setConfirmDeleteExam(null)}>Cancel</button>
              <button
                type="button"
                style={{ ...s.primaryBtn, backgroundColor: "#dc2626" }}
                onClick={async () => {
                  try {
                    const res = await apiFetch(`/v2/exams/${confirmDeleteExam.id}`, { method: "DELETE" })
                    setSuccess(res.message || `Removed "${confirmDeleteExam.title}".`)
                    setConfirmDeleteExam(null)
                    await loadAll()
                  } catch (err) {
                    setError(err.message)
                  }
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {updatingScoreModal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(15, 23, 42, 0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 }}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!updatingScoreModal.reason.trim()) {
                setError("Reason for score modification is required.")
                return
              }
              try {
                await apiFetch(`/admin/reports/${updatingScoreModal.id}/score`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    score: Number(updatingScoreModal.newScore),
                    reason: updatingScoreModal.reason.trim(),
                  }),
                })
                setSuccess("Score updated and recorded in audit log.")
                setUpdatingScoreModal(null)
                await loadAll()
              } catch (err) {
                setError(err.message)
              }
            }}
            style={{ width: "100%", maxWidth: 440, backgroundColor: "#fff", borderRadius: 10, padding: 20, display: "flex", flexDirection: "column", gap: 10 }}
          >
            <h3 style={{ margin: "0 0 4px 0", color: "#0f2544" }}>Update Score</h3>
            <div style={{ fontSize: 13, color: "#475569" }}>
              <strong>{updatingScoreModal.studentName}</strong> ({updatingScoreModal.studentId}) • {updatingScoreModal.examTitle}
            </div>
            <div style={{ fontSize: 13, color: "#475569" }}>
              Current: <strong>{updatingScoreModal.currentScore} / {updatingScoreModal.totalMarks}</strong>
              {updatingScoreModal.totalMarks > 0 && (
                <span> • Preview: <strong>{Math.round((Number(updatingScoreModal.newScore || 0) / updatingScoreModal.totalMarks) * 100)}%</strong></span>
              )}
            </div>
            <input
              required
              type="number"
              step="0.5"
              style={s.input}
              placeholder="Updated Marks"
              value={updatingScoreModal.newScore}
              onChange={(e) => setUpdatingScoreModal({ ...updatingScoreModal, newScore: e.target.value })}
            />
            <input
              required
              style={s.input}
              placeholder="Mandatory reason for score modification..."
              value={updatingScoreModal.reason}
              onChange={(e) => setUpdatingScoreModal({ ...updatingScoreModal, reason: e.target.value })}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
              <button type="button" style={s.secondaryBtn} onClick={() => setUpdatingScoreModal(null)}>Cancel</button>
              <button type="submit" style={s.primaryBtn}>Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {editingExamModal && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(15, 23, 42, 0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 }}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await apiFetch(`/v2/exams/${editingExamModal.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    title: editingExamModal.title,
                    durationMinutes: Number(editingExamModal.durationMinutes) || 60,
                    subjectId: editingExamModal.subjectId || undefined,
                    instructions: editingExamModal.instructions,
                    startTime: editingExamModal.startTime ? new Date(editingExamModal.startTime).toISOString() : undefined,
                    endTime: editingExamModal.endTime ? new Date(editingExamModal.endTime).toISOString() : undefined,
                  }),
                })
                setSuccess("Examination updated.")
                setEditingExamModal(null)
                await loadAll()
              } catch (err) {
                setError(err.message)
              }
            }}
            style={{ width: "100%", maxWidth: 480, backgroundColor: "#fff", borderRadius: 10, padding: 20, display: "flex", flexDirection: "column", gap: 10 }}
          >
            <h3 style={{ margin: "0 0 6px 0", color: "#0f2544" }}>Edit Examination</h3>
            <input required style={s.input} placeholder="Title" value={editingExamModal.title} onChange={(e) => setEditingExamModal({ ...editingExamModal, title: e.target.value })} />
            <input required type="number" min="1" style={s.input} placeholder="Duration (minutes)" value={editingExamModal.durationMinutes} onChange={(e) => setEditingExamModal({ ...editingExamModal, durationMinutes: e.target.value })} />
            <select style={s.input} value={editingExamModal.subjectId} onChange={(e) => setEditingExamModal({ ...editingExamModal, subjectId: e.target.value })}>
              <option value="">Not Assigned</option>
              {subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.name} ({sub.code})</option>)}
            </select>
            <input type="datetime-local" style={s.input} value={editingExamModal.startTime} onChange={(e) => setEditingExamModal({ ...editingExamModal, startTime: e.target.value })} />
            <input type="datetime-local" style={s.input} value={editingExamModal.endTime} onChange={(e) => setEditingExamModal({ ...editingExamModal, endTime: e.target.value })} />
            <textarea style={s.input} placeholder="Instructions" value={editingExamModal.instructions} onChange={(e) => setEditingExamModal({ ...editingExamModal, instructions: e.target.value })} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
              <button type="button" style={s.secondaryBtn} onClick={() => setEditingExamModal(null)}>Cancel</button>
              <button type="submit" style={s.primaryBtn}>Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "exams" && (
        <div>
          <div style={s.card}>
            <h3 style={s.cardTitle}>6-Step Examination Creation Wizard — Step {examWizardStep} of 6</h3>

            {examWizardStep === 1 && (
              <div style={s.formRow}>
                <input
                  style={s.input}
                  placeholder="Examination Title"
                  value={newExam.title}
                  onChange={(e) => setNewExam({ ...newExam, title: e.target.value })}
                />
                <select
                  style={s.input}
                  value={newExam.subjectId}
                  onChange={(e) => setNewExam({ ...newExam, subjectId: e.target.value })}
                >
                  <option value="">Select Subject</option>
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>{sub.name}</option>
                  ))}
                </select>
                <select
                  style={s.input}
                  value={newExam.departmentId}
                  onChange={(e) => setNewExam({ ...newExam, departmentId: e.target.value })}
                >
                  <option value="">Select Department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
                <input
                  style={s.input}
                  placeholder="Semester"
                  value={newExam.semester}
                  onChange={(e) => setNewExam({ ...newExam, semester: e.target.value })}
                />
                <input
                  style={s.input}
                  placeholder="Section"
                  value={newExam.section}
                  onChange={(e) => setNewExam({ ...newExam, section: e.target.value })}
                />
                <textarea
                  style={{ ...s.input, width: "100%" }}
                  placeholder="Examination Instructions"
                  value={newExam.instructions}
                  onChange={(e) => setNewExam({ ...newExam, instructions: e.target.value })}
                />
              </div>
            )}

            {examWizardStep === 2 && (
              <div>
                <div style={s.formRow}>
                  <input
                    style={{ ...s.input, flex: 1 }}
                    placeholder="Question text"
                    value={manualQ.questionText}
                    onChange={(e) => setManualQ({ ...manualQ, questionText: e.target.value })}
                  />
                  <select
                    style={s.input}
                    value={manualQ.questionType}
                    onChange={(e) =>
                      setManualQ({
                        ...manualQ,
                        questionType: e.target.value,
                        options: e.target.value === "TRUE_FALSE" ? ["True", "False"] : ["", "", "", ""],
                      })
                    }
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="TRUE_FALSE">True / False</option>
                  </select>
                  <input
                    style={{ ...s.input, width: 80 }}
                    type="number"
                    min={1}
                    value={manualQ.marks}
                    onChange={(e) => setManualQ({ ...manualQ, marks: Number(e.target.value) })}
                  />
                </div>
                {manualQ.questionType === "MCQ" && (
                  <div style={s.formRow}>
                    {manualQ.options.map((opt, idx) => (
                      <input
                        key={idx}
                        style={s.input}
                        placeholder={`Option ${idx + 1}`}
                        value={opt}
                        onChange={(e) => {
                          const next = [...manualQ.options]
                          next[idx] = e.target.value
                          setManualQ({ ...manualQ, options: next })
                        }}
                      />
                    ))}
                  </div>
                )}
                <div style={s.formRow}>
                  <input
                    style={s.input}
                    placeholder="Correct Answer (exact match)"
                    value={manualQ.correctAnswer}
                    onChange={(e) => setManualQ({ ...manualQ, correctAnswer: e.target.value })}
                  />
                  <button
                    type="button"
                    style={s.primaryBtn}
                    onClick={() => {
                      if (!manualQ.questionText || !manualQ.correctAnswer) return
                      setNewExam({ ...newExam, questions: [...newExam.questions, { ...manualQ }] })
                      setManualQ({ questionText: "", questionType: "MCQ", options: ["", "", "", ""], correctAnswer: "", marks: 1 })
                    }}
                  >
                    Save & Add Next
                  </button>
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() => {
                      const csv = [
                        "Question,Question Type,Option A,Option B,Option C,Option D,Correct Answer,Marks,Difficulty,Topic",
                        "What is 2+2?,MCQ,3,4,5,6,4,2,easy,Arithmetic",
                        "The Earth orbits the Sun.,TRUE_FALSE,,,,,True,1,easy,Science",
                      ].join("\n")
                      const blob = new Blob([csv], { type: "text/csv" })
                      const a = document.createElement("a")
                      a.href = URL.createObjectURL(blob)
                      a.download = "question_import_template.csv"
                      a.click()
                    }}
                  >
                    Download CSV Template
                  </button>
                  <input
                    type="file"
                    accept=".csv"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const text = await file.text()
                      const lines = text.split(/\r?\n/).filter(Boolean)
                      const rows = lines.slice(1).map((line) => {
                        const [questionText, questionType, optionA, optionB, optionC, optionD, correctAnswer, marks, difficulty, topic] =
                          line.split(",").map((c) => c.trim())
                        return { questionText, questionType, optionA, optionB, optionC, optionD, correctAnswer, marks, difficulty, topic }
                      })
                      const preview = await apiFetch("/v2/questions/bulk-validate", {
                        method: "POST",
                        body: JSON.stringify({ rows }),
                      })
                      setQImportPreview(preview)
                    }}
                  />
                </div>
                {qImportPreview && (
                  <div style={{ margin: "12px 0", padding: 12, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
                    <div style={{ fontSize: 13, marginBottom: 8 }}>
                      Valid: <strong>{qImportPreview.validCount}</strong> • Invalid: <strong>{qImportPreview.invalidCount}</strong> • Duplicates: <strong>{qImportPreview.duplicateCount}</strong> • Marks: <strong>{qImportPreview.totalMarks}</strong>
                    </div>
                    {qImportPreview.rows.filter((r) => !r.valid).map((r) => (
                      <div key={r.rowNumber} style={{ fontSize: 12, color: "#991b1b" }}>
                        Row {r.rowNumber}: {r.errors.join("; ")}
                      </div>
                    ))}
                    <button
                      type="button"
                      style={{ ...s.primaryBtn, marginTop: 8 }}
                      disabled={qImportPreview.validCount === 0}
                      onClick={() => {
                        const validQs = qImportPreview.rows.filter((r) => r.valid)
                        setNewExam({ ...newExam, questions: [...newExam.questions, ...validQs] })
                        setQImportPreview(null)
                      }}
                    >
                      Import {qImportPreview.validCount} Valid Questions
                    </button>
                  </div>
                )}
                <p style={{ fontSize: 13 }}>
                  Questions Added: <strong>{newExam.questions.length}</strong> • Total Marks:{" "}
                  <strong>{newExam.questions.reduce((sum, q) => sum + (q.marks || 1), 0)}</strong>
                </p>
              </div>
            )}

            {examWizardStep === 3 && (
              <div style={s.formRow}>
                <input
                  style={s.input}
                  type="number"
                  placeholder="Passing Marks"
                  value={newExam.passingMarks}
                  onChange={(e) => setNewExam({ ...newExam, passingMarks: Number(e.target.value) })}
                />
                <select
                  style={s.input}
                  value={newExam.attemptPolicy}
                  onChange={(e) => setNewExam({ ...newExam, attemptPolicy: e.target.value })}
                >
                  <option value="unlimited">Unlimited Attempts</option>
                  <option value="single">Single Attempt</option>
                  <option value="limited">Limited Attempts</option>
                </select>
                {newExam.attemptPolicy === "limited" && (
                  <input
                    style={{ ...s.input, width: 110 }}
                    type="number"
                    min={1}
                    placeholder="Max Attempts"
                    value={newExam.maxAttempts}
                    onChange={(e) => setNewExam({ ...newExam, maxAttempts: Number(e.target.value) })}
                  />
                )}
                <select
                  style={s.input}
                  value={newExam.scoringPolicy}
                  onChange={(e) => setNewExam({ ...newExam, scoringPolicy: e.target.value })}
                >
                  <option value="latest">Final Score: Latest</option>
                  <option value="highest">Final Score: Highest</option>
                  <option value="first">Final Score: First</option>
                  <option value="average">Final Score: Average</option>
                </select>
                <label style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={newExam.randomizeQuestions}
                    onChange={(e) => setNewExam({ ...newExam, randomizeQuestions: e.target.checked })}
                  />{" "}
                  Randomize Questions
                </label>
                <label style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={newExam.shuffleOptions}
                    onChange={(e) => setNewExam({ ...newExam, shuffleOptions: e.target.checked })}
                  />{" "}
                  Shuffle Options
                </label>
              </div>
            )}

            {examWizardStep === 4 && (
              <div style={s.formRow}>
                <select
                  style={s.input}
                  value={newExam.durationMinutes}
                  onChange={(e) => setNewExam({ ...newExam, durationMinutes: Number(e.target.value) })}
                >
                  <option value={30}>30 minutes</option>
                  <option value={60}>60 minutes</option>
                  <option value={90}>90 minutes</option>
                  <option value={120}>120 minutes</option>
                </select>
                <select
                  style={s.input}
                  value={newExam.windowPreset}
                  onChange={(e) => setNewExam({ ...newExam, windowPreset: e.target.value })}
                >
                  <option value="24h">24 Hours Window</option>
                  <option value="48h">48 Hours Window</option>
                  <option value="7d">7 Days Window</option>
                </select>
                <select
                  style={s.input}
                  value={newExam.lateStartPolicy}
                  onChange={(e) => setNewExam({ ...newExam, lateStartPolicy: e.target.value })}
                >
                  <option value="cutoff_at_end">Late Start: Auto-submit at Closing Time</option>
                  <option value="full_duration">Late Start: Allow Full Duration</option>
                  <option value="block_insufficient">Late Start: Block if Insufficient Time</option>
                </select>
              </div>
            )}

            {examWizardStep === 5 && (
              <div>
                <div style={s.filterBar}>
                  <input
                    style={s.input}
                    placeholder="Search students..."
                    value={assignSearch}
                    onChange={(e) => setAssignSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() =>
                      setNewExam({
                        ...newExam,
                        studentIds: users.filter((u) => u.role === "student" && u.status === "active").map((u) => u.id),
                      })
                    }
                  >
                    Select All Matching ({users.filter((u) => u.role === "student" && u.status === "active").length})
                  </button>
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={() => setNewExam({ ...newExam, studentIds: [] })}
                  >
                    Clear Selection ({newExam.studentIds.length})
                  </button>
                </div>
                {users
                  .filter((u) => u.role === "student")
                  .filter((u) => !assignSearch || u.name.toLowerCase().includes(assignSearch.toLowerCase()) || u.id.toLowerCase().includes(assignSearch.toLowerCase()))
                  .map((stu) => (
                    <label key={stu.id} style={{ display: "block", fontSize: 13, marginBottom: 6 }}>
                      <input
                        type="checkbox"
                        checked={newExam.studentIds.includes(stu.id)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...newExam.studentIds, stu.id]
                            : newExam.studentIds.filter((id) => id !== stu.id)
                          setNewExam({ ...newExam, studentIds: next })
                        }}
                      />{" "}
                      {stu.name} ({stu.id})
                    </label>
                  ))}
              </div>
            )}

            {examWizardStep === 6 && (
              <div>
                <p><strong>Title:</strong> {newExam.title || "(Untitled)"}</p>
                <p><strong>Questions:</strong> {newExam.questions.length} • <strong>Total Marks:</strong> {newExam.questions.reduce((sum, q) => sum + (q.marks || 1), 0)}</p>
                <p><strong>Assigned Students:</strong> {newExam.studentIds.length}</p>
                <div style={s.formRow}>
                  <button
                    type="button"
                    style={s.secondaryBtn}
                    onClick={async () => {
                      const nowMs = Date.now()
                      const hours = newExam.windowPreset === "48h" ? 48 : newExam.windowPreset === "7d" ? 168 : 24
                      await apiFetch("/v2/exams", {
                        method: "POST",
                        body: JSON.stringify({
                          ...newExam,
                          startTime: new Date(nowMs).toISOString(),
                          endTime: new Date(nowMs + hours * 3600 * 1000).toISOString(),
                          isPublished: false,
                        }),
                      })
                      setExamWizardStep(1)
                      await loadAll()
                      setSuccess("Examination saved as draft.")
                    }}
                  >
                    Save as Draft
                  </button>
                  <button
                    type="button"
                    style={s.primaryBtn}
                    disabled={newExam.questions.length === 0 || newExam.studentIds.length === 0}
                    onClick={async () => {
                      const nowMs = Date.now()
                      const hours = newExam.windowPreset === "48h" ? 48 : newExam.windowPreset === "7d" ? 168 : 24
                      await apiFetch("/v2/exams", {
                        method: "POST",
                        body: JSON.stringify({
                          ...newExam,
                          startTime: new Date(nowMs).toISOString(),
                          endTime: new Date(nowMs + hours * 3600 * 1000).toISOString(),
                          isPublished: true,
                        }),
                      })
                      setExamWizardStep(1)
                      await loadAll()
                      setSuccess("Examination saved as draft.")
                    }}
                  >
                    Publish Examination
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              {examWizardStep > 1 && (
                <button type="button" style={s.secondaryBtn} onClick={() => setExamWizardStep((w) => w - 1)}>
                  Previous
                </button>
              )}
              {examWizardStep < 6 && (
                <button type="button" style={s.primaryBtn} onClick={() => setExamWizardStep((w) => w + 1)}>
                  Next
                </button>
              )}
            </div>
          </div>

          <div style={s.kpiGrid}>
            <KpiCard label="Total Exams" value={adminExams.length} />
            <KpiCard label="Published" value={adminExams.filter((e) => e.is_published).length} />
            <KpiCard label="Drafts" value={adminExams.filter((e) => !e.is_published && e.status !== "archived").length} />
            <KpiCard label="Total Attempts" value={adminExams.reduce((sum, e) => sum + (e.attempt_count || 0), 0)} />
          </div>

          <div style={s.card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
              <h3 style={{ ...s.cardTitle, margin: 0 }}>All Examinations</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  style={s.input}
                  placeholder="Search exams..."
                  value={examSearch}
                  onChange={(e) => setExamSearch(e.target.value)}
                />
                <select
                  style={s.input}
                  value={examStatusFilter}
                  onChange={(e) => setExamStatusFilter(e.target.value)}
                >
                  <option value="">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="completed">Closed / Completed</option>
                  <option value="archived">Archived</option>
                </select>
                <button type="button" style={s.secondaryBtn} onClick={loadAll}>
                  Refresh
                </button>
              </div>
            </div>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Title</th>
                  <th style={s.th}>Subject</th>
                  <th style={s.th}>Questions / Marks</th>
                  <th style={s.th}>Assigned</th>
                  <th style={s.th}>Duration</th>
                  <th style={s.th}>Policy</th>
                  <th style={s.th}>Status</th>
                  <th style={s.th}>Attempts</th>
                  <th style={s.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {adminExams
                  .filter((ex) => (examStatusFilter ? ex.status === examStatusFilter : ex.status !== "archived"))
                  .filter((ex) => !examSearch || ex.title.toLowerCase().includes(examSearch.toLowerCase()))
                  .map((ex) => (
                  <tr key={ex.id}>
                    <td style={s.td}>{ex.title}</td>
                    <td style={s.td}>{ex.subject_name || "-"}</td>
                    <td style={s.td}>{ex.question_count} Qs / {ex.total_marks || 0} M</td>
                    <td style={s.td}>{ex.assigned_count || 0}</td>
                    <td style={s.td}>{ex.duration_minutes} min</td>
                    <td style={s.td}>{ex.attempt_policy || "unlimited"}</td>
                    <td style={s.td}>{ex.status}</td>
                    <td style={s.td}>{ex.attempt_count}</td>
                    <td style={{ ...s.td, position: "relative" }}>
                      <button
                        type="button"
                        style={s.secondaryBtn}
                        onClick={() => setOpenMenuId(openMenuId === ex.id ? null : ex.id)}
                      >
                        ⋮
                      </button>
                      {openMenuId === ex.id && (
                        <div style={{ position: "absolute", right: 12, top: "85%", zIndex: 50, display: "flex", flexDirection: "column", gap: 4, minWidth: 170, background: "#fff", border: "1px solid #cbd5e1", borderRadius: 6, padding: 6, boxShadow: "0 10px 25px rgba(15,23,42,0.15)" }}>
                          <button
                            type="button"
                            style={s.secondaryBtn}
                            onClick={() => {
                              setEditingExamModal({
                                id: ex.id,
                                title: ex.title || "",
                                durationMinutes: ex.duration_minutes || 60,
                                subjectId: ex.subject_id || "",
                                instructions: ex.instructions || "",
                                startTime: ex.start_time ? String(ex.start_time).slice(0, 16) : "",
                                endTime: ex.end_time ? String(ex.end_time).slice(0, 16) : "",
                              })
                              setOpenMenuId(null)
                            }}
                          >
                            Edit Examination
                          </button>
                          <button
                            type="button"
                            style={s.secondaryBtn}
                            onClick={async () => {
                              await apiFetch(`/v2/exams/${ex.id}/duplicate`, { method: "POST" })
                              setOpenMenuId(null)
                              await loadAll()
                              setSuccess(`Duplicated "${ex.title}".`)
                            }}
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            style={s.secondaryBtn}
                            onClick={async () => {
                              await apiFetch(`/v2/exams/${ex.id}/lifecycle`, {
                                method: "PATCH",
                                body: JSON.stringify({ status: ex.is_published ? "draft" : "published" }),
                              })
                              setOpenMenuId(null)
                              await loadAll()
                            }}
                          >
                            {ex.is_published ? "Unpublish" : "Publish"}
                          </button>
                          <button
                            type="button"
                            style={s.secondaryBtn}
                            onClick={async () => {
                              await apiFetch(`/v2/exams/${ex.id}/lifecycle`, {
                                method: "PATCH",
                                body: JSON.stringify({ status: "completed" }),
                              })
                              setOpenMenuId(null)
                              await loadAll()
                            }}
                          >
                            Close Examination
                          </button>
                          <button
                            type="button"
                            style={s.secondaryBtn}
                            onClick={() => {
                              setConfirmDeleteExam(ex)
                              setOpenMenuId(null)
                            }}
                          >
                            Delete / Archive
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "reports" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={s.card}>
            <h3 style={s.cardTitle}>Academic Intelligence Engine</h3>
            <AcademicIntelligence token={token} />
          </div>
        <div style={s.card}>
          <h3 style={s.cardTitle}>Examination Reports & Score Management</h3>
          {reports.length === 0 ? (
            <p style={s.empty}>No examination reports found.</p>
          ) : (
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Student</th>
                  <th style={s.th}>Exam</th>
                  <th style={s.th}>Score</th>
                  <th style={s.th}>Status</th>
                  <th style={s.th}>Proctoring</th>
                  <th style={s.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id}>
                    <td style={s.td}>{r.student_name} ({r.student_id})</td>
                    <td style={s.td}>{r.exam_title}</td>
                    <td style={s.td}>{r.score} / {r.total_marks} ({r.percentage}%)</td>
                    <td style={s.td}>{r.status}</td>
                    <td style={s.td}>Focus: {r.focus_alerts} • Multi: {r.multi_face_alerts}</td>
                    <td style={s.td}>
                      <button
                        type="button"
                        style={s.secondaryBtn}
                        onClick={() => setOpenMenuId(openMenuId === r.id ? null : r.id)}
                      >
                        ⋮
                      </button>
                      {openMenuId === r.id && (
                        <div style={{ position: "absolute", right: 12, top: "85%", zIndex: 50, display: "flex", flexDirection: "column", gap: 4, minWidth: 150, background: "#fff", border: "1px solid #cbd5e1", borderRadius: 6, padding: 6, boxShadow: "0 10px 25px rgba(15,23,42,0.15)" }}>
                          <button
                            type="button"
                            style={s.secondaryBtn}
                            onClick={() => {
                              setUpdatingScoreModal({
                                id: r.id,
                                studentName: r.student_name || r.student_id,
                                studentId: r.student_id,
                                examTitle: r.exam_title || r.exam_id,
                                attemptId: r.attempt_id || r.id,
                                currentScore: r.score,
                                totalMarks: r.total_marks || 0,
                                newScore: String(r.score ?? 0),
                                reason: "",
                              })
                              setOpenMenuId(null)
                            }}
                          >
                            Update Score
                          </button>
                          <button
                            type="button"
                            style={s.secondaryBtn}
                            onClick={async () => {
                              if (!window.confirm("Soft-delete this report?")) return
                              await apiFetch(`/admin/reports/${r.id}`, { method: "DELETE" })
                              setOpenMenuId(null)
                              loadAll()
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        </div>
      )}

      {activeTab === "audit" && overview && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>System Audit Logs</h3>
          {overview.recentAuditLogs.length === 0 ? (
            <p style={s.empty}>No audit logs recorded.</p>
          ) : (
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Timestamp</th>
                  <th style={s.th}>Actor</th>
                  <th style={s.th}>Role</th>
                  <th style={s.th}>Action</th>
                  <th style={s.th}>Target</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentAuditLogs.map((log) => (
                  <tr key={log.id}>
                    <td style={s.td}>{new Date(log.created_at).toLocaleString()}</td>
                    <td style={s.td}>{log.actor_id || "-"}</td>
                    <td style={s.td}>{log.actor_role || "-"}</td>
                    <td style={s.td}>{log.action}</td>
                    <td style={s.td}>{log.target_id || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === "account" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={s.card}>
            <h3 style={s.cardTitle}>About RemoteExam</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, fontSize: 13, color: "#334155" }}>
              <div><strong>Application:</strong> RemoteExam 3.5</div>
              <div><strong>Version:</strong> 3.5.0</div>
              <div><strong>Database:</strong> SQLite (WAL)</div>
              <div><strong>Platforms:</strong> Web, Electron, Capacitor Android</div>
            </div>
          </div>
        <div style={s.card}>
          <h3 style={s.cardTitle}>Administrator Account Settings</h3>
          <p style={{ fontSize: 13, color: "#64748b" }}>Login ID: <strong>{user?.id}</strong></p>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setError("")
              setSuccess("")
              try {
                await apiFetch("/admin/account", {
                  method: "PATCH",
                  body: JSON.stringify(adminAccountForm),
                })
                setSuccess("Administrator account updated.")
                setAdminAccountForm((f) => ({ ...f, currentPassword: "", newPassword: "" }))
              } catch (err) {
                setError(err.message)
              }
            }}
            style={s.formRow}
          >
            <input
              style={s.input}
              placeholder="Full Name"
              value={adminAccountForm.name}
              onChange={(e) => setAdminAccountForm({ ...adminAccountForm, name: e.target.value })}
              required
            />
            <input
              style={s.input}
              type="email"
              placeholder="Email Address"
              value={adminAccountForm.email}
              onChange={(e) => setAdminAccountForm({ ...adminAccountForm, email: e.target.value })}
            />
            <input
              style={s.input}
              type="password"
              placeholder="Current Password (required)"
              value={adminAccountForm.currentPassword}
              onChange={(e) => setAdminAccountForm({ ...adminAccountForm, currentPassword: e.target.value })}
              required
            />
            <input
              style={s.input}
              type="password"
              placeholder="New Password (optional, min 6)"
              value={adminAccountForm.newPassword}
              onChange={(e) => setAdminAccountForm({ ...adminAccountForm, newPassword: e.target.value })}
            />
            <button type="submit" style={s.primaryBtn}>Save Changes</button>
          </form>
        </div>
        </div>
      )}

      {activeTab === "academics" && (
        <div style={s.twoCol}>
          <div style={s.card}>
            <h3 style={s.cardTitle}>Departments</h3>
            <form onSubmit={handleCreateDept} style={s.formRow}>
              <input
                style={s.input}
                placeholder="Department Name"
                value={newDept.name}
                onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                required
              />
              <input
                style={s.input}
                placeholder="Code (e.g. CSE)"
                value={newDept.code}
                onChange={(e) => setNewDept({ ...newDept, code: e.target.value })}
                required
              />
              <button type="submit" style={s.primaryBtn}>
                Add
              </button>
            </form>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Code</th>
                  <th style={s.th}>Name</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td style={s.td}>{d.code}</td>
                    <td style={s.td}>{d.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={s.card}>
            <h3 style={s.cardTitle}>Subjects</h3>
            <form onSubmit={handleCreateSubject} style={s.formRow}>
              <input
                style={s.input}
                placeholder="Subject Name"
                value={newSubj.name}
                onChange={(e) => setNewSubj({ ...newSubj, name: e.target.value })}
                required
              />
              <input
                style={s.input}
                placeholder="Code (e.g. CS301)"
                value={newSubj.code}
                onChange={(e) => setNewSubj({ ...newSubj, code: e.target.value })}
                required
              />
              <select
                style={s.input}
                value={newSubj.departmentId}
                onChange={(e) =>
                  setNewSubj({ ...newSubj, departmentId: e.target.value })
                }
              >
                <option value="">All / No Dept</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code}
                  </option>
                ))}
              </select>
              <button type="submit" style={s.primaryBtn}>
                Add
              </button>
            </form>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Code</th>
                  <th style={s.th}>Name</th>
                  <th style={s.th}>Department</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((subj) => (
                  <tr key={subj.id}>
                    <td style={s.td}>{subj.code}</td>
                    <td style={s.td}>{subj.name}</td>
                    <td style={s.td}>{subj.department_name || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}

function KpiCard({ label, value }) {
  return (
    <div style={s.kpiCard}>
      <div style={s.kpiValue}>{value}</div>
      <div style={s.kpiLabel}>{label}</div>
    </div>
  )
}

const s = {
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
    gap: 16,
    marginBottom: 24,
  },
  kpiCard: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    padding: 18,
  },
  kpiValue: { fontSize: 28, fontWeight: 700, color: "#0f2544" },
  kpiLabel: { fontSize: 13, color: "#64748b", marginTop: 4 },
  twoCol: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
    gap: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    padding: 20,
    marginBottom: 20,
    overflowX: "auto",
  },
  cardTitle: { margin: "0 0 14px 0", fontSize: 16, fontWeight: 700, color: "#0f2544" },
  formRow: { display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  filterBar: { display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  input: {
    padding: "8px 12px",
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    fontSize: 13,
    minWidth: 160,
  },
  primaryBtn: {
    padding: "8px 16px",
    borderRadius: 6,
    border: "none",
    backgroundColor: "#1d4ed8",
    color: "#ffffff",
    fontWeight: 600,
    fontSize: 13,
    cursor: "pointer",
  },
  secondaryBtn: {
    padding: "5px 10px",
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    backgroundColor: "#f8fafc",
    color: "#0f172a",
    fontSize: 12,
    cursor: "pointer",
  },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: {
    textAlign: "left",
    padding: "10px 8px",
    borderBottom: "2px solid #e2e8f0",
    color: "#475569",
    fontWeight: 600,
  },
  td: { padding: "10px 8px", borderBottom: "1px solid #f1f5f9" },
  badge: { padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600 },
  alertError: {
    backgroundColor: "#fef2f2",
    border: "1px solid #fecaca",
    color: "#991b1b",
    padding: "10px 14px",
    borderRadius: 8,
    marginBottom: 16,
    fontSize: 13,
  },
  alertSuccess: {
    backgroundColor: "#f0fdf4",
    border: "1px solid #bbf7d0",
    color: "#166534",
    padding: "10px 14px",
    borderRadius: 8,
    marginBottom: 16,
    fontSize: 13,
  },
  loading: { fontSize: 13, color: "#64748b", marginBottom: 12 },
  empty: { fontSize: 13, color: "#64748b" },
}
