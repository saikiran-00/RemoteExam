import { useCallback, useEffect, useState } from "react"
import { API_BASE } from "../config/api"

const TYPE_COLORS = {
  exam: { bg: "#dbeafe", text: "#1e40af", label: "Examination" },
  holiday: { bg: "#fee2e2", text: "#991b1b", label: "Holiday" },
  academic: { bg: "#dcfce7", text: "#166534", label: "Academic Event" },
  announcement: { bg: "#fef3c7", text: "#92400e", label: "Announcement" },
  study_reminder: { bg: "#f3e8ff", text: "#6b21a8", label: "Study Reminder" },
}

export default function AcademicCalendar({ token, role }) {
  const [events, setEvents] = useState([])
  const [viewMode, setViewMode] = useState("month")
  const [cursorDate, setCursorDate] = useState(() => new Date())
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState("all")
  const [error, setError] = useState("")
  const [info, setInfo] = useState("")
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({
    title: "",
    eventType: role === "student" ? "study_reminder" : "academic",
    startTime: new Date().toISOString().slice(0, 16),
    endTime: new Date().toISOString().slice(0, 16),
    description: "",
  })

  const loadEvents = useCallback(async () => {
    setError("")
    try {
      const res = await fetch(`${API_BASE}/v3/calendar/events`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Failed to load calendar events")
      setEvents(data.events || [])
    } catch (err) {
      setError(err.message)
    }
  }, [token])

  useEffect(() => {
    loadEvents()
  }, [loadEvents])

  const filtered = events.filter((ev) => {
    if (typeFilter !== "all" && ev.eventType !== typeFilter) return false
    if (search && !`${ev.title} ${ev.subjectName || ""}`.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const shiftPeriod = (dir) => {
    const d = new Date(cursorDate)
    if (viewMode === "month") d.setMonth(d.getMonth() + dir)
    else if (viewMode === "week") d.setDate(d.getDate() + dir * 7)
    else d.setDate(d.getDate() + dir)
    setCursorDate(d)
  }

  const handleExportIcs = async () => {
    const res = await fetch(`${API_BASE}/v3/calendar/export.ics`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "remoteexam-calendar.ics"
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    setError("")
    setInfo("")
    try {
      const res = await fetch(`${API_BASE}/v3/calendar/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Failed to create event")
      setInfo("Calendar event added.")
      setShowCreate(false)
      setForm({ ...form, title: "", description: "" })
      loadEvents()
    } catch (err) {
      setError(err.message)
    }
  }

  const handleDelete = async (id) => {
    setError("")
    try {
      const res = await fetch(`${API_BASE}/v3/calendar/events/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Failed to delete event")
      setSelectedEvent(null)
      loadEvents()
    } catch (err) {
      setError(err.message)
    }
  }

  const year = cursorDate.getFullYear()
  const month = cursorDate.getMonth()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const monthDays = Array.from({ length: firstDay + daysInMonth }, (_, i) => (i < firstDay ? null : i - firstDay + 1))

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {error && <div style={{ padding: 10, backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: 6, fontSize: 13 }}>{error}</div>}
      {info && <div style={{ padding: 10, backgroundColor: "#dcfce7", color: "#166534", borderRadius: 6, fontSize: 13 }}>{info}</div>}

      {/* Toolbar */}
      <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => setCursorDate(new Date())} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer", fontSize: 13 }}>Today</button>
          <button type="button" onClick={() => shiftPeriod(-1)} style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer" }}>&lt;</button>
          <button type="button" onClick={() => shiftPeriod(1)} style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer" }}>&gt;</button>
          <strong style={{ fontSize: 15, color: "#0f2544", marginLeft: 4 }}>
            {cursorDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </strong>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {["month", "week", "day"].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              style={{
                padding: "6px 12px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                backgroundColor: viewMode === m ? "#0f2544" : "#fff",
                color: viewMode === m ? "#fff" : "#334155",
                cursor: "pointer",
                fontSize: 12,
                textTransform: "capitalize",
              }}
            >
              {m}
            </button>
          ))}
          <button type="button" onClick={() => setShowCreate(!showCreate)} style={{ padding: "6px 12px", borderRadius: 6, border: "none", backgroundColor: "#2563eb", color: "#fff", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
            {role === "student" ? "+ Study Reminder" : "+ Academic Event"}
          </button>
          <button type="button" onClick={handleExportIcs} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#f8fafc", color: "#0f2544", cursor: "pointer", fontSize: 12 }}>
            Export .ICS
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search events or subjects..."
          style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, minWidth: 220 }}
        />
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}>
          <option value="all">All Event Types</option>
          <option value="exam">Examinations</option>
          <option value="holiday">Holidays</option>
          <option value="academic">Academic Events</option>
          <option value="study_reminder">Study Reminders</option>
        </select>
      </div>

      {/* Create Event Form */}
      {showCreate && (
        <form onSubmit={handleCreate} style={{ backgroundColor: "#fff", border: "1px solid #cbd5e1", borderRadius: 8, padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          <input required placeholder="Event Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
          {role !== "student" && (
            <select value={form.eventType} onChange={(e) => setForm({ ...form, eventType: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}>
              <option value="academic">Academic Event</option>
              <option value="holiday">Institutional Holiday</option>
              <option value="announcement">Scheduled Announcement</option>
            </select>
          )}
          <input type="datetime-local" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
          <input type="datetime-local" required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }} />
          <button type="submit" style={{ padding: "8px 14px", borderRadius: 6, border: "none", backgroundColor: "#0f2544", color: "#fff", cursor: "pointer", fontSize: 13 }}>Save Event</button>
        </form>
      )}

      {/* Calendar Grid / Agenda */}
      <div style={{ backgroundColor: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
        {viewMode === "month" ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6 }}>
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textAlign: "center", paddingBottom: 6 }}>{d}</div>
            ))}
            {monthDays.map((day, idx) => {
              if (!day) return <div key={`empty_${idx}`} style={{ minHeight: 72, backgroundColor: "#f8fafc", borderRadius: 4 }} />
              const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const dayEvents = filtered.filter((ev) => String(ev.startTime || "").startsWith(dateStr))
              return (
                <div key={dateStr} style={{ minHeight: 72, border: "1px solid #e2e8f0", borderRadius: 4, padding: 4, fontSize: 11 }}>
                  <div style={{ fontWeight: 700, color: "#0f2544", marginBottom: 4 }}>{day}</div>
                  {dayEvents.slice(0, 2).map((ev) => {
                    const tc = TYPE_COLORS[ev.eventType] || TYPE_COLORS.academic
                    return (
                      <div
                        key={ev.id}
                        onClick={() => setSelectedEvent(ev)}
                        style={{ backgroundColor: tc.bg, color: tc.text, padding: "2px 4px", borderRadius: 3, marginBottom: 2, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                      >
                        {ev.title}
                      </div>
                    )
                  })}
                  {dayEvents.length > 2 && <div style={{ fontSize: 10, color: "#64748b" }}>+{dayEvents.length - 2} more</div>}
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>No events match the current filter.</p>
            ) : (
              filtered.map((ev) => {
                const tc = TYPE_COLORS[ev.eventType] || TYPE_COLORS.academic
                return (
                  <div
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    style={{ padding: 10, border: "1px solid #e2e8f0", borderRadius: 6, display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", flexWrap: "wrap", gap: 8 }}
                  >
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 6px", borderRadius: 4, backgroundColor: tc.bg, color: tc.text, marginRight: 8 }}>{tc.label}</span>
                      <strong style={{ fontSize: 14, color: "#0f2544" }}>{ev.title}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>{new Date(ev.startTime).toLocaleString()}</div>
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>

      {/* Event Detail Drawer */}
      {selectedEvent && (
        <div style={{ backgroundColor: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, padding: 14, display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h4 style={{ margin: "0 0 6px 0", color: "#0f2544" }}>{selectedEvent.title}</h4>
            <div style={{ fontSize: 13, color: "#475569" }}>
              Start: {new Date(selectedEvent.startTime).toLocaleString()} • End: {new Date(selectedEvent.endTime || selectedEvent.startTime).toLocaleString()}
            </div>
            {selectedEvent.subjectName && <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>Subject: {selectedEvent.subjectName}</div>}
            {selectedEvent.description && <div style={{ fontSize: 13, color: "#334155", marginTop: 6 }}>{selectedEvent.description}</div>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {!selectedEvent.readOnly && (
              <button type="button" onClick={() => handleDelete(selectedEvent.id)} style={{ padding: "6px 12px", borderRadius: 6, border: "none", backgroundColor: "#dc2626", color: "#fff", cursor: "pointer", fontSize: 12 }}>
                Delete
              </button>
            )}
            <button type="button" onClick={() => setSelectedEvent(null)} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid #cbd5e1", backgroundColor: "#fff", cursor: "pointer", fontSize: 12 }}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
