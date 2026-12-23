# RemoteExam — Architecture

## Backend (`backend/`)
- `src/server.js`: Express 5 entrypoint, mounts middleware, v2 routes, and legacy `/api/*` routes.
- `src/config/auth.js`: JWT secret, token expiration (`8h`), and `ENABLE_DEMO_MODE` flag.
- `src/database/sqlite.js`: SQLite connection, WAL/FK pragmas, and schema initialization.
- `src/database/migrateFromJson.js`: Transactional migration from `database.json` to `remoteexam.db`.
- `src/middleware/auth.js`: `loginRateLimiter`, `authenticate(db)`, and `authorizeRoles(...roles)`.
- `src/routes/v2Routes.js`: Auth, Admin User/Department/Subject management, and Faculty ownership-scoped routes.

## Frontend (`frontend/`)
- `src/config/api.js`: Centralized `API_BASE` (`import.meta.env.VITE_API_URL || "http://localhost:5000/api"`).
- `src/utils/platform.js`: Platform-agnostic fullscreen adapter (Electron `window.remoteExam` vs Web/Capacitor).
- `src/App.jsx`: Main React 19 application (student exam, MediaPipe face/liveness detection, admin dashboard).
- `electron/main.cjs` & `electron/preload.cjs`: Optional Electron desktop wrapper.
