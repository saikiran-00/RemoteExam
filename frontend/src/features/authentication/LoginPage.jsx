import { useState } from "react"
import "./LoginPage.css"

export default function LoginPage({
  userId,
  password,
  error,
  loading,
  onUserIdChange,
  onPasswordChange,
  onSubmit,
}) {
  const [showPassword, setShowPassword] = useState(false)

  return (
    <div className="re-login-root">
      <div className="re-login-mesh" aria-hidden="true" />

      <div className="re-login-shell">
        <section className="re-brand-pane" aria-label="RemoteExam Security">
          <div className="re-shield-stage">
            <div className="re-orbit re-orbit-1" />
            <div className="re-orbit re-orbit-2" />
            <svg
              className="re-shield-svg"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M32 6L10 15V31C10 45.2 19.4 57.6 32 60C44.6 57.6 54 45.2 54 31V15L32 6Z"
                fill="rgba(30, 58, 138, 0.55)"
                stroke="#60A5FA"
                strokeWidth="2.5"
              />
              <path
                d="M24 32L29.5 37.5L41 25"
                stroke="#E0F2FE"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <h1 className="re-brand-title">RemoteExam</h1>
          <p className="re-brand-tagline">
            Intelligent Assessment. Trusted Integrity.
          </p>
        </section>

        <section className="re-form-pane">
          <div className="re-glass-card">
            <h2 className="re-welcome">Welcome back</h2>
            <p className="re-subtitle">
              Sign in with your institutional credentials
            </p>

            {error && (
              <div className="re-error-box" role="alert">
                {error}
              </div>
            )}

            <form onSubmit={onSubmit} noValidate>
              <div className="re-field">
                <label className="re-label" htmlFor="re-user-id">
                  User ID
                </label>
                <div className="re-input-wrap">
                  <input
                    id="re-user-id"
                    className="re-input"
                    type="text"
                    autoComplete="username"
                    value={userId}
                    onChange={(e) => onUserIdChange(e.target.value)}
                    placeholder="Enter your User ID"
                    required
                  />
                </div>
              </div>

              <div className="re-field">
                <label className="re-label" htmlFor="re-password">
                  Password
                </label>
                <div className="re-input-wrap">
                  <input
                    id="re-password"
                    className="re-input re-input-pw"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => onPasswordChange(e.target.value)}
                    placeholder="Enter your password"
                    required
                  />
                  <button
                    type="button"
                    className="re-toggle-pw"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="re-submit-btn"
                disabled={loading}
              >
                {loading && <span className="re-spinner" aria-hidden="true" />}
                {loading ? "Signing in..." : "Sign In"}
              </button>
            </form>

            <div className="re-card-footer">
              <span>Need account assistance? Contact your administrator.</span>
              <span className="re-version">RemoteExam v2.0</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
