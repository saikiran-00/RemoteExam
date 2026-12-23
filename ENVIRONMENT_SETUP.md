# RemoteExam — Environment Setup

## 1. System & Tool Versions
Verified on this machine:
- **OS:** Windows (PowerShell `5.1.26100.10248`)
- **Node.js:** `v24.12.0`
- **npm:** `11.6.2`
- **Git:** `git version 2.56.0.windows.1`

---

## 2. Dependencies Status
- **Backend (`backend/package.json`):** `node_modules` is already installed.
  - Core: `express`, `cors`, `bcryptjs`, `jsonwebtoken`, `dotenv`, `nodemon`
  - AWS Cognito (installed, currently unused in `server.js`): `@aws-sdk/client-cognito-identity-provider`, `aws-jwt-verify`
- **Frontend (`frontend/package.json`):** `node_modules` is already installed.
  - Core: `react`, `react-dom`, `@mediapipe/tasks-vision`, `vite`, `eslint`, `electron`, `electron-builder`

If you ever need to reinstall dependencies cleanly without modifying lockfiles:
```powershell
cd backend; npm ci
cd ..\frontend; npm ci
```

---

## 3. Environment Variables (`backend/.env`)
Existing `backend/.env` is preserved and contains:
- `PORT=5000`
- `AWS_REGION=ap-south-1`
- `COGNITO_USER_POOL_ID` (configured)
- `COGNITO_CLIENT_ID` (configured)

> **Note:** `backend/src/server.js` currently uses `PORT = 5000` and `process.env.JWT_SECRET` (falling back to a development secret) and does not yet reference the Cognito environment variables.

---

## 4. MediaPipe & Electron Assets
- **MediaPipe WASM:** Present in `frontend/public/mediapipe/wasm/` (`vision_wasm_internal.*`, `vision_wasm_module_internal.*`, `vision_wasm_nosimd_internal.*`).
- **Face Detector Model:** Present at `frontend/src/assets/blaze_face_short_range.tflite`.
- **Electron:** Configured via `frontend/electron/main.cjs` and `frontend/electron/preload.cjs`, loading `frontend/dist/index.html`.

---

## 5. Quick-Start Scripts (Windows)
- `START_PROJECT.bat` — Starts backend (`http://localhost:5000`) and frontend (`http://localhost:5173`) in separate terminal windows.
- `START_DESKTOP.bat` — Starts backend (`http://localhost:5000`) and launches the Electron desktop app (`npm run desktop`).
- `CHECK_PROJECT.bat` — Checks Node/npm/Git versions and runs `npm run lint` and `npm run build` in `frontend/`.
- `.gitignore` — Excludes `.env`, `node_modules/`, `frontend/dist/`, `frontend/release/`, and `frontend/windows-build/` from Git tracking.
