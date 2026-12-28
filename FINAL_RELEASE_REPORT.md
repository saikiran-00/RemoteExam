# RemoteExam 3.5 — Final Release Readiness Report

## 1. Feature & Verification Matrix

| Feature | Root Cause / Notes | Files Modified | Status |
| :--- | :--- | :--- | :--- |
| **Examination Delete & Archive** | `window.confirm` blocked in Electron; default list showed `archived` exams. Replaced with React modal (`confirmDeleteExam`) and excluded `status === 'archived'` from default list. | `frontend/src/features/admin/AdminPortal.jsx` | **PASS** |
| **Edit Examination** | `window.prompt` blocked in Electron. Replaced with inline `editingExamModal` saving via `PATCH /api/v2/exams/:id`. | `frontend/src/features/admin/AdminPortal.jsx` | **PASS** |
| **Floating Three-Dot Action Menu** | Inline menu expanded table row height. Converted to `position: absolute` floating dropdown. | `frontend/src/features/admin/AdminPortal.jsx` | **PASS** |
| **Score-Only Result Display** | Removed Pass/Fail labels from Approval Centre, Academic Intelligence, and Student My Results while preserving DB records. | `ApprovalCentre.jsx`, `AcademicIntelligence.jsx`, `StudentPortal.jsx` | **PASS** |
| **Update Score Modal** | `window.prompt` blocked in Electron. Replaced with `updatingScoreModal` with live percentage preview & mandatory reason. | `frontend/src/features/admin/AdminPortal.jsx` | **PASS** |
| **Academic Intelligence Engine** | SQL referenced `u.department` instead of `u.department_id` and `attempts` instead of `results`. Fixed SQLite queries. | `backend/src/routes/v3Routes.js` | **PASS** |
| **Smart Academic Calendar** | SQL referenced `e.department` instead of `e.department_id`. Fixed SQLite queries. | `backend/src/routes/v3Routes.js` | **PASS** |
| **Student Examination Window Check** | Expired exams showed `Available` before readiness. Added pre-readiness `Closed / Expired` & `Scheduled` checks. | `frontend/src/features/student/StudentPortal.jsx` | **PASS** |
| **AI Proctoring & Liveness** | MediaPipe FaceLandmarker + Audio + Focus monitoring integrated. | `StudentPortal.jsx` | **MANUAL TEST REQUIRED** |
| **Android Capacitor Build** | Ready for `npx cap sync android` & APK build after user approval. | `frontend/capacitor.config.json` | **MANUAL TEST REQUIRED** |

## 2. Startup & Build Commands (Windows PowerShell)
- **Backend**: `cd backend; npm start`
- **Frontend (Browser)**: `cd frontend; npm run dev`
- **Frontend Production Build (for Electron & Android)**: `cd frontend; npm run build`
