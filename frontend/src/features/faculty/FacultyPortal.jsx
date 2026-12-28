import { useCallback, useEffect, useState } from "react"
import DashboardLayout from "../../layouts/DashboardLayout"
import AcademicCalendar from "../../components/AcademicCalendar"
import { API_BASE } from "../../config/api"

const NAV_ITEMS = [
  { id: "overview", label: "Faculty Overview" },
  { id: "live-control", label: "Live Exam Control" },
  { id: "question-bank", label: "Question Bank" },
  { id: "create-exam", label: "Create Exam (Wizard)" },
  { id: "calendar", label: "Academic Calendar" },
  { id: "results", label: "Results" },
  { id: "analytics", label: "Analytics & Reports" },
]

export default function FacultyPortal({ token, user, onLogout }) {
  const [activeTab, setActiveTab] = useState("overview")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  const [overview, setOverview] = useState(null)
  const [questions, setQuestions] = useState([])
  const [subjects, setSubjects] = useState([])
  const [results, setResults] = useState([])
  const [analyticsExamId, setAnalyticsExamId] = useState("")
  const [analyticsData, setAnalyticsData] = useState(null)

  // Question Bank Filters & Form
  const [qbSearch, setQbSearch] = useState("")
  const [qbDifficulty, setQbDifficulty] = useState("")
  const [newQ, setNewQ] = useState({
    questionText: "",
    questionType: "MCQ",
    optionsText: "Option A, Option B, Option C, Option D",
    correctAnswer: "Option A",
    marks: 1,
    subjectId: "",
    topic: "",
    difficulty: "medium",
    explanation: "",
  })

  // 6-Step Exam Wizard State
  const [wizardStep, setWizardStep] = useState(1)
  const [examForm, setExamForm] = useState({
    title: "",
    description: "",
    instructions: "",
    durationMinutes: 60,
    passingMarks: 40,
    accessCode: "",
    maxAttempts: 1,
    randomizeQuestions: false,
    shuffleOptions: false,
    negativeMarking: 0,
    selectedQuestionIds: [],
    studentIdsText: "",
    proctoringConfig: {
      webcamEnabled: true,
      livenessRequired: true,
      multipleFaceMonitoring: true,
      focusLossMonitoring: true,
    },
  })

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

  const loadData = useCallback(async () => {
    setError("")
    try {
      const [ov, qb, subjs, resData] = await Promise.all([
        apiFetch("/faculty/overview"),
        apiFetch("/question-bank"),
        apiFetch("/admin/subjects"),
        apiFetch("/faculty/results"),
      ])
      setOverview(ov)
      setQuestions(qb.questions || [])
      setSubjects(subjs.subjects || [])
      setResults(resData.results || [])
    } catch (err) {
      setError(err.message)
    }
  }, [apiFetch])

  useEffect(() => {
    loadData()
  }, [loadData])

  async function handleCreateQuestion(e) {
    e.preventDefault()
    setError("")
    setSuccess("")
    try {
      const options =
        newQ.questionType === "TRUE_FALSE"
          ? ["True", "False"]
          : newQ.optionsText
              .split(",")
              .map((o) => o.trim())
              .filter(Boolean)
      await apiFetch("/question-bank", {
        method: "POST",
        body: JSON.stringify({
          ...newQ,
          options,
        }),
      })
      setSuccess("Question added to Question Bank.")
      setNewQ({ ...newQ, questionText: "", topic: "", explanation: "" })
      loadData()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleCreateExam(publishNow) {
    setError("")
    setSuccess("")
    try {
      const selectedQs = questions.filter((q) =>
        examForm.selectedQuestionIds.includes(q.id)
      )
      const studentIds = examForm.studentIdsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)

      await apiFetch("/v2/exams", {
        method: "POST",
        body: JSON.stringify({
          ...examForm,
          isPublished: publishNow,
          questions: selectedQs,
          studentIds,
        }),
      })
      setSuccess(
        publishNow
          ? "Examination published successfully."
          : "Examination saved as draft."
      )
      setWizardStep(1)
      setActiveTab("overview")
      loadData()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleLifecycle(examId, status) {
    setError("")
    try {
      await apiFetch(`/v2/exams/${examId}/lifecycle`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      })
      loadData()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handlePublishResult(resultId, published) {
    setError("")
    try {
      await apiFetch(`/v2/results/${resultId}/publish`, {
        method: "PATCH",
        body: JSON.stringify({ published }),
      })
      loadData()
    } catch (err) {
      setError(err.message)
    }
  }

  const filteredQuestions = questions.filter((q) => {
    if (qbDifficulty && q.difficulty !== qbDifficulty) return false
    if (qbSearch) {
      const term = qbSearch.toLowerCase()
      return (
        q.questionText.toLowerCase().includes(term) ||
        (q.topic || "").toLowerCase().includes(term)
      )
    }
    return true
  })

  const selectedTotalMarks = questions
    .filter((q) => examForm.selectedQuestionIds.includes(q.id))
    .reduce((sum, q) => sum + (q.marks || 1), 0)

  return (
    <DashboardLayout
      title={NAV_ITEMS.find((n) => n.id === activeTab)?.label || "Faculty"}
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

      {activeTab === "calendar" && <AcademicCalendar token={token} role="faculty" />}
      {activeTab === "overview" && overview && (
        <div>
          <div style={s.kpiGrid}>
            <Kpi label="My Exams" value={overview.stats.myExams} />
            <Kpi label="Draft" value={overview.stats.draftExams} />
            <Kpi label="Published" value={overview.stats.publishedExams} />
            <Kpi label="Active" value={overview.stats.activeExams} />
            <Kpi label="Assigned Students" value={overview.stats.totalAssignedStudents} />
          </div>

          <div style={s.card}>
            <h3 style={s.cardTitle}>My Examinations</h3>
            {overview.exams.length === 0 ? (
              <p style={s.empty}>No examinations created yet.</p>
            ) : (
              <table style={s.table}>
                <thead>
                  <tr>
                    <th style={s.th}>Title</th>
                    <th style={s.th}>Duration</th>
                    <th style={s.th}>Status</th>
                    <th style={s.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.exams.map((ex) => (
                    <tr key={ex.id}>
                      <td style={s.td}>{ex.title}</td>
                      <td style={s.td}>{ex.duration_minutes} min</td>
                      <td style={s.td}>{ex.status}</td>
                      <td style={s.td}>
                        {!ex.is_published && (
                          <button
                            type="button"
                            style={s.primaryBtn}
                            onClick={() => handleLifecycle(ex.id, "published")}
                          >
                            Publish
                          </button>
                        )}{" "}
                        <button
                          type="button"
                          style={s.secondaryBtn}
                          onClick={() => handleLifecycle(ex.id, "archived")}
                        >
                          Archive
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {activeTab === "live-control" && overview && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>Live Examination Control</h3>
          <p style={s.empty}>
            Select an examination from Overview to monitor active attempts, send warnings, or terminate an attempt via <code>/api/faculty/exams/:examId/live</code>.
          </p>
          {overview.recentAttempts?.length === 0 ? (
            <p style={s.empty}>No active or recent attempts.</p>
          ) : (
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Attempt ID</th>
                  <th style={s.th}>Student ID</th>
                  <th style={s.th}>Status</th>
                  <th style={s.th}>Focus Violations</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentAttempts.map((a) => (
                  <tr key={a.id}>
                    <td style={s.td}>{a.id}</td>
                    <td style={s.td}>{a.student_id}</td>
                    <td style={s.td}>{a.status}</td>
                    <td style={s.td}>{a.focus_violations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === "question-bank" && (
        <div>
          <div style={s.card}>
            <h3 style={s.cardTitle}>Add Question to Bank</h3>
            <form onSubmit={handleCreateQuestion} style={s.colForm}>
              <input
                style={s.input}
                placeholder="Question text"
                value={newQ.questionText}
                onChange={(e) => setNewQ({ ...newQ, questionText: e.target.value })}
                required
              />
              <div style={s.row}>
                <select
                  style={s.input}
                  value={newQ.questionType}
                  onChange={(e) => setNewQ({ ...newQ, questionType: e.target.value })}
                >
                  <option value="MCQ">Multiple Choice (MCQ)</option>
                  <option value="TRUE_FALSE">True / False</option>
                </select>
                <select
                  style={s.input}
                  value={newQ.difficulty}
                  onChange={(e) => setNewQ({ ...newQ, difficulty: e.target.value })}
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
                <select
                  style={s.input}
                  value={newQ.subjectId}
                  onChange={(e) => setNewQ({ ...newQ, subjectId: e.target.value })}
                >
                  <option value="">No Subject</option>
                  {subjects.map((subj) => (
                    <option key={subj.id} value={subj.id}>
                      {subj.name}
                    </option>
                  ))}
                </select>
                <input
                  style={s.input}
                  placeholder="Topic"
                  value={newQ.topic}
                  onChange={(e) => setNewQ({ ...newQ, topic: e.target.value })}
                />
                <input
                  style={s.input}
                  type="number"
                  min={1}
                  placeholder="Marks"
                  value={newQ.marks}
                  onChange={(e) => setNewQ({ ...newQ, marks: Number(e.target.value) })}
                />
              </div>
              {newQ.questionType === "MCQ" && (
                <input
                  style={s.input}
                  placeholder="Comma-separated options"
                  value={newQ.optionsText}
                  onChange={(e) => setNewQ({ ...newQ, optionsText: e.target.value })}
                />
              )}
              <input
                style={s.input}
                placeholder="Correct Answer (must match an option)"
                value={newQ.correctAnswer}
                onChange={(e) => setNewQ({ ...newQ, correctAnswer: e.target.value })}
                required
              />
              <button type="submit" style={s.primaryBtn}>
                Save Question
              </button>
            </form>
          </div>

          <div style={s.card}>
            <div style={s.row}>
              <input
                style={s.input}
                placeholder="Search questions or topics..."
                value={qbSearch}
                onChange={(e) => setQbSearch(e.target.value)}
              />
              <select
                style={s.input}
                value={qbDifficulty}
                onChange={(e) => setQbDifficulty(e.target.value)}
              >
                <option value="">All Difficulties</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Question</th>
                  <th style={s.th}>Type</th>
                  <th style={s.th}>Difficulty</th>
                  <th style={s.th}>Marks</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuestions.map((q) => (
                  <tr key={q.id}>
                    <td style={s.td}>{q.questionText}</td>
                    <td style={s.td}>{q.questionType}</td>
                    <td style={s.td}>{q.difficulty}</td>
                    <td style={s.td}>{q.marks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "create-exam" && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>6-Step Examination Wizard — Step {wizardStep} of 6</h3>

          {wizardStep === 1 && (
            <div style={s.colForm}>
              <input
                style={s.input}
                placeholder="Examination Title"
                value={examForm.title}
                onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
              />
              <textarea
                style={s.input}
                placeholder="Description"
                value={examForm.description}
                onChange={(e) => setExamForm({ ...examForm, description: e.target.value })}
              />
              <textarea
                style={s.input}
                placeholder="Instructions for students"
                value={examForm.instructions}
                onChange={(e) => setExamForm({ ...examForm, instructions: e.target.value })}
              />
            </div>
          )}

          {wizardStep === 2 && (
            <div style={s.colForm}>
              <label style={s.label}>
                Duration (minutes):
                <input
                  style={s.input}
                  type="number"
                  value={examForm.durationMinutes}
                  onChange={(e) =>
                    setExamForm({ ...examForm, durationMinutes: Number(e.target.value) })
                  }
                />
              </label>
              <label style={s.label}>
                Passing Marks:
                <input
                  style={s.input}
                  type="number"
                  value={examForm.passingMarks}
                  onChange={(e) =>
                    setExamForm({ ...examForm, passingMarks: Number(e.target.value) })
                  }
                />
              </label>
              <label style={s.label}>
                Access Code (optional):
                <input
                  style={s.input}
                  value={examForm.accessCode}
                  onChange={(e) => setExamForm({ ...examForm, accessCode: e.target.value })}
                />
              </label>
              <label style={s.label}>
                <input
                  type="checkbox"
                  checked={examForm.randomizeQuestions}
                  onChange={(e) =>
                    setExamForm({ ...examForm, randomizeQuestions: e.target.checked })
                  }
                />{" "}
                Randomize Questions
              </label>
            </div>
          )}

          {wizardStep === 3 && (
            <div>
              <p>Selected Marks Total: {selectedTotalMarks}</p>
              {questions.map((q) => {
                const checked = examForm.selectedQuestionIds.includes(q.id)
                return (
                  <label key={q.id} style={{ display: "block", marginBottom: 8 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...examForm.selectedQuestionIds, q.id]
                          : examForm.selectedQuestionIds.filter((id) => id !== q.id)
                        setExamForm({ ...examForm, selectedQuestionIds: next })
                      }}
                    />{" "}
                    {q.questionText} ({q.marks} marks)
                  </label>
                )
              })}
            </div>
          )}

          {wizardStep === 4 && (
            <div style={s.colForm}>
              <input
                style={s.input}
                placeholder="Comma-separated Student IDs (e.g. STUDENT001, STU002)"
                value={examForm.studentIdsText}
                onChange={(e) =>
                  setExamForm({ ...examForm, studentIdsText: e.target.value })
                }
              />
            </div>
          )}

          {wizardStep === 5 && (
            <div style={s.colForm}>
              <label>
                <input
                  type="checkbox"
                  checked={examForm.proctoringConfig.webcamEnabled}
                  onChange={(e) =>
                    setExamForm({
                      ...examForm,
                      proctoringConfig: {
                        ...examForm.proctoringConfig,
                        webcamEnabled: e.target.checked,
                      },
                    })
                  }
                />{" "}
                Webcam Monitoring Enabled
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={examForm.proctoringConfig.livenessRequired}
                  onChange={(e) =>
                    setExamForm({
                      ...examForm,
                      proctoringConfig: {
                        ...examForm.proctoringConfig,
                        livenessRequired: e.target.checked,
                      },
                    })
                  }
                />{" "}
                Liveness Verification Required
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={examForm.proctoringConfig.focusLossMonitoring}
                  onChange={(e) =>
                    setExamForm({
                      ...examForm,
                      proctoringConfig: {
                        ...examForm.proctoringConfig,
                        focusLossMonitoring: e.target.checked,
                      },
                    })
                  }
                />{" "}
                Focus-Loss Event Monitoring
              </label>
            </div>
          )}

          {wizardStep === 6 && (
            <div>
              <p><strong>Title:</strong> {examForm.title || "(Untitled)"}</p>
              <p><strong>Duration:</strong> {examForm.durationMinutes} min</p>
              <p><strong>Questions Selected:</strong> {examForm.selectedQuestionIds.length} ({selectedTotalMarks} marks)</p>
              <div style={s.row}>
                <button type="button" style={s.secondaryBtn} onClick={() => handleCreateExam(false)}>
                  Save as Draft
                </button>
                <button type="button" style={s.primaryBtn} onClick={() => handleCreateExam(true)}>
                  Publish Examination
                </button>
              </div>
            </div>
          )}

          <div style={{ ...s.row, marginTop: 20 }}>
            {wizardStep > 1 && (
              <button
                type="button"
                style={s.secondaryBtn}
                onClick={() => setWizardStep((w) => w - 1)}
              >
                Previous
              </button>
            )}
            {wizardStep < 6 && (
              <button
                type="button"
                style={s.primaryBtn}
                onClick={() => setWizardStep((w) => w + 1)}
              >
                Next
              </button>
            )}
          </div>
        </div>
      )}

      {activeTab === "analytics" && overview && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>Examination Analytics & Reports</h3>
          <div style={s.row}>
            <select
              style={s.input}
              value={analyticsExamId}
              onChange={async (e) => {
                const id = e.target.value
                setAnalyticsExamId(id)
                if (!id) {
                  setAnalyticsData(null)
                  return
                }
                try {
                  const data = await apiFetch(`/faculty/exams/${id}/analytics`)
                  setAnalyticsData(data)
                } catch (err) {
                  setError(err.message)
                }
              }}
            >
              <option value="">Select an Examination...</option>
              {overview.exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
            {analyticsExamId && (
              <>
                <button
                  type="button"
                  style={s.primaryBtn}
                  onClick={() => window.print()}
                >
                  Print / Save PDF
                </button>
                <a
                  href={`${API_BASE}/faculty/exams/${analyticsExamId}/export/results.csv`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ ...s.secondaryBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" }}
                >
                  Export CSV
                </a>
              </>
            )}
          </div>

          {analyticsData && (
            <div>
              <div style={s.kpiGrid}>
                <Kpi label="Assigned" value={analyticsData.summary.totalAssigned} />
                <Kpi label="Attempted" value={analyticsData.summary.totalAttempted} />
                <Kpi label="Submitted" value={analyticsData.summary.totalSubmitted} />
                <Kpi label="Pass %" value={`${analyticsData.summary.passPercentage}%`} />
                <Kpi label="Avg Marks" value={analyticsData.summary.averageMarks} />
              </div>

              <h4 style={{ margin: "16px 0 8px 0" }}>Question-Level Performance</h4>
              <table style={s.table}>
                <thead>
                  <tr>
                    <th style={s.th}>Question</th>
                    <th style={s.th}>Answered</th>
                    <th style={s.th}>Correct</th>
                    <th style={s.th}>Correct %</th>
                  </tr>
                </thead>
                <tbody>
                  {analyticsData.questionAnalytics.map((qa) => (
                    <tr key={qa.questionId}>
                      <td style={s.td}>{qa.questionText}</td>
                      <td style={s.td}>{qa.totalAnswered}</td>
                      <td style={s.td}>{qa.correctCount}</td>
                      <td style={s.td}>{qa.correctPercentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === "results" && (
        <div style={s.card}>
          <h3 style={s.cardTitle}>Examination Results</h3>
          {results.length === 0 ? (
            <p style={s.empty}>No results recorded yet.</p>
          ) : (
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Student ID</th>
                  <th style={s.th}>Exam ID</th>
                  <th style={s.th}>Score</th>
                  <th style={s.th}>Percentage</th>
                  <th style={s.th}>Published</th>
                  <th style={s.th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id}>
                    <td style={s.td}>{r.student_id}</td>
                    <td style={s.td}>{r.exam_id}</td>
                    <td style={s.td}>{r.score} / {r.total_marks}</td>
                    <td style={s.td}>{r.percentage}%</td>
                    <td style={s.td}>{r.published ? "Yes" : "No"}</td>
                    <td style={s.td}>
                      <button
                        type="button"
                        style={s.secondaryBtn}
                        onClick={() => handlePublishResult(r.id, !r.published)}
                      >
                        {r.published ? "Unpublish" : "Publish"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </DashboardLayout>
  )
}

function Kpi({ label, value }) {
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
    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
    gap: 16,
    marginBottom: 20,
  },
  kpiCard: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    padding: 16,
  },
  kpiValue: { fontSize: 26, fontWeight: 700, color: "#0f2544" },
  kpiLabel: { fontSize: 13, color: "#64748b", marginTop: 4 },
  card: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 10,
    padding: 20,
    marginBottom: 20,
    overflowX: "auto",
  },
  cardTitle: { margin: "0 0 14px 0", fontSize: 16, fontWeight: 700, color: "#0f2544" },
  colForm: { display: "flex", flexDirection: "column", gap: 12 },
  row: { display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 12 },
  label: { display: "flex", flexDirection: "column", gap: 4, fontSize: 13 },
  input: {
    padding: "8px 12px",
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    fontSize: 13,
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
    padding: "6px 12px",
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
  empty: { fontSize: 13, color: "#64748b" },
}
