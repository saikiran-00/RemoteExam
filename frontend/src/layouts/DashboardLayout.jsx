import { useEffect, useState } from "react"
import { isAndroidApp } from "../utils/androidPlatform"

export default function DashboardLayout({
  title,
  user,
  navItems,
  activeTab,
  onSelectTab,
  onLogout,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("re_sidebar_collapsed") === "true")
  const [theme, setTheme] = useState(() => localStorage.getItem("re_theme") || "light")
  const [cmdOpen, setCmdOpen] = useState(false)
  const [cmdQuery, setCmdQuery] = useState("")
  const [notifOpen, setNotifOpen] = useState(false)

  useEffect(() => {
    localStorage.setItem("re_sidebar_collapsed", String(collapsed))
  }, [collapsed])

  useEffect(() => {
    localStorage.setItem("re_theme", theme)
  }, [theme])

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setCmdOpen((v) => !v)
        setCmdQuery("")
      } else if (e.key === "Escape") {
        setCmdOpen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const isDark =
    theme === "dark" ||
    (theme === "system" && typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches)

  const filteredCmd = navItems.filter((item) =>
    item.label.toLowerCase().includes(cmdQuery.toLowerCase())
  )

  return (
    <div
      style={{
        ...styles.shell,
        backgroundColor: isDark ? "#0b1120" : "#f8fafc",
        color: isDark ? "#f1f5f9" : "#0f172a",
      }}
    >
      {/* Mobile Header */}
      <header style={styles.mobileHeader} className="re-mobile-header">
        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          style={styles.menuBtn}
          aria-label="Toggle navigation"
        >
          ☰
        </button>
        <span style={styles.brandText}>RemoteExam</span>
        <span style={styles.rolePill}>{user?.role?.toUpperCase()}</span>
      </header>

      {/* Sidebar */}
      <aside
        style={{
          ...styles.sidebar,
          width: collapsed ? 72 : 248,
          ...(drawerOpen ? styles.sidebarOpen : {}),
        }}
      >
        <div>
          <div style={styles.sidebarBrand}>
            <div style={styles.brandLogo}>RE</div>
            {!collapsed && (
              <div>
                <div style={styles.brandTitle}>RemoteExam</div>
                <div style={styles.brandSub}>v3.0 Workspace</div>
              </div>
            )}
          </div>

          <nav style={styles.navList}>
            {navItems.map((item) => {
              const active = activeTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => {
                    onSelectTab(item.id)
                    setDrawerOpen(false)
                  }}
                  style={{
                    ...styles.navItem,
                    ...(active ? styles.navItemActive : {}),
                  }}
                >
                  {collapsed ? item.label.slice(0, 2).toUpperCase() : item.label}
                </button>
              )
            })}
          </nav>
        </div>

        <div style={styles.sidebarFooter}>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            style={styles.logoutBtn}
          >
            {collapsed ? "»" : "Collapse Sidebar"}
          </button>
          {!collapsed && (
            <div style={styles.userCard}>
              <div style={styles.userName}>{user?.name || user?.id}</div>
              <div style={styles.userMeta}>
                {user?.id} • <span style={styles.roleBadge}>{user?.role}</span>
              </div>
            </div>
          )}
          <button type="button" onClick={onLogout} style={styles.logoutBtn}>
            {collapsed ? "Exit" : "Sign Out"}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main style={styles.main}>
        <div
          style={{
            ...styles.topBar,
            backgroundColor: isDark ? "#0f172a" : "#ffffff",
            borderBottomColor: isDark ? "#1e293b" : "#e2e8f0",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 11, color: "#64748b" }}>RemoteExam / {user?.role}</span>
            <h1 style={{ ...styles.pageTitle, color: isDark ? "#f8fafc" : "#0f172a" }}>{title}</h1>
          </div>
          <div style={styles.topBarRight}>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              style={styles.cmdBtn}
              aria-label="Notifications"
            >
              Notifications
            </button>
            <button
              type="button"
              onClick={() => {
                setCmdOpen(true)
                setCmdQuery("")
              }}
              style={styles.cmdBtn}
            >
              Search (Ctrl+K)
            </button>
            <select
              aria-label="Theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              style={styles.themeSelect}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
            <span style={styles.rolePill}>{user?.role?.toUpperCase()}</span>
          </div>
        </div>
        <div style={styles.content}>
          {notifOpen && (
            <div style={{ marginBottom: 16, padding: 14, backgroundColor: isDark ? "#1e293b" : "#ffffff", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <strong>Notifications</strong>
                <button type="button" onClick={() => setNotifOpen(false)} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#64748b" }}>Close</button>
              </div>
              <div style={{ color: "#64748b" }}>All systems operational. Press Ctrl+K anytime for quick navigation.</div>
            </div>
          )}
          {children}
        </div>
      </main>

      {/* Ctrl+K Command Palette */}
      {cmdOpen && (
        <div style={styles.cmdOverlay} onClick={() => setCmdOpen(false)}>
          <div style={styles.cmdModal} onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              style={styles.cmdInput}
              placeholder="Jump to module... (Esc to close)"
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filteredCmd[0]) {
                  onSelectTab(filteredCmd[0].id)
                  setCmdOpen(false)
                }
              }}
            />
            <div style={{ maxHeight: 260, overflowY: "auto", marginTop: 8 }}>
              {filteredCmd.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  style={styles.cmdItem}
                  onClick={() => {
                    onSelectTab(item.id)
                    setCmdOpen(false)
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {isAndroidApp() && user?.role === "student" && (
        <nav className="re-android-bottom-nav" aria-label="Mobile Navigation">
          <button type="button" className={activeTab === "home" ? "active" : ""} onClick={() => onSelectTab("home")}>Home</button>
          <button type="button" className={activeTab === "exams" ? "active" : ""} onClick={() => onSelectTab("exams")}>Exams</button>
          <button type="button" className={activeTab === "results" ? "active" : ""} onClick={() => onSelectTab("results")}>Results</button>
          <button type="button" onClick={() => setDrawerOpen(true)}>More</button>
        </nav>
      )}
    </div>
  )
}

const styles = {
  shell: {
    display: "flex",
    minHeight: "100vh",
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  },
  mobileHeader: {
    display: "none",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 16px",
    backgroundColor: "#0f172a",
    color: "#ffffff",
  },
  menuBtn: {
    background: "transparent",
    border: "1px solid rgba(255,255,255,0.25)",
    color: "#fff",
    borderRadius: 6,
    padding: "4px 10px",
    fontSize: 18,
    cursor: "pointer",
  },
  brandText: { fontWeight: 700, fontSize: 16 },
  sidebar: {
    backgroundColor: "#0f172a",
    color: "#e2e8f0",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: "18px 12px",
    flexShrink: 0,
    transition: "width 0.15s ease",
  },
  sidebarOpen: { display: "flex" },
  sidebarBrand: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    paddingBottom: 18,
    borderBottom: "1px solid rgba(255,255,255,0.1)",
  },
  brandLogo: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: "#2563eb",
    color: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 800,
    fontSize: 13,
    flexShrink: 0,
  },
  brandTitle: { fontWeight: 700, fontSize: 15, color: "#ffffff" },
  brandSub: { fontSize: 11, color: "#94a3b8" },
  navList: { display: "flex", flexDirection: "column", gap: 4, marginTop: 16 },
  navItem: {
    textAlign: "left",
    padding: "9px 12px",
    borderRadius: 6,
    border: "none",
    backgroundColor: "transparent",
    color: "#cbd5e1",
    fontSize: 13,
    fontWeight: 500,
    cursor: "pointer",
  },
  navItemActive: {
    backgroundColor: "#2563eb",
    color: "#ffffff",
    fontWeight: 600,
  },
  sidebarFooter: {
    borderTop: "1px solid rgba(255,255,255,0.1)",
    paddingTop: 12,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  userCard: { padding: "4px 6px" },
  userName: { fontSize: 13, fontWeight: 600, color: "#ffffff" },
  userMeta: { fontSize: 11, color: "#94a3b8", marginTop: 2 },
  roleBadge: { textTransform: "capitalize", color: "#93c5fd" },
  logoutBtn: {
    padding: "7px 10px",
    borderRadius: 6,
    border: "1px solid rgba(255,255,255,0.18)",
    backgroundColor: "transparent",
    color: "#f8fafc",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600,
  },
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0 },
  topBar: {
    borderBottom: "1px solid #e2e8f0",
    padding: "12px 24px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  pageTitle: { margin: 0, fontSize: 18, fontWeight: 700 },
  topBarRight: { display: "flex", alignItems: "center", gap: 10 },
  cmdBtn: {
    padding: "6px 12px",
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    backgroundColor: "#f8fafc",
    color: "#334155",
    fontSize: 12,
    cursor: "pointer",
  },
  themeSelect: {
    padding: "5px 8px",
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    fontSize: 12,
  },
  rolePill: {
    backgroundColor: "#dbeafe",
    color: "#1e40af",
    padding: "4px 10px",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
  },
  content: { padding: 24, flex: 1 },
  cmdOverlay: {
    position: "fixed",
    inset: 0,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    paddingTop: 90,
    zIndex: 999,
  },
  cmdModal: {
    width: "100%",
    maxWidth: 460,
    backgroundColor: "#ffffff",
    borderRadius: 10,
    padding: 14,
    boxShadow: "0 20px 50px rgba(15, 23, 42, 0.35)",
  },
  cmdInput: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    fontSize: 14,
    boxSizing: "border-box",
  },
  cmdItem: {
    display: "block",
    width: "100%",
    textAlign: "left",
    padding: "9px 10px",
    border: "none",
    background: "transparent",
    borderRadius: 6,
    fontSize: 13,
    cursor: "pointer",
    color: "#0f172a",
  },
}
