# RemoteExam 3.5 — Final QA & Verification Report

## 1. Critical Bug Investigation & Repairs

| Feature / Issue | Root Cause | Repair Performed | Modified Files | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Student Examination Access (`Examination window has ended.`)** | Stored exams (`TOC`, `BIO`, `chemisrty`) had `end_time` in `2026-12-23`/`2026-12-24` (genuinely expired as of `2026-12-28`). However, `StudentPortal.jsx` displayed them as `Available` and allowed entering Device Readiness & Liveness before backend `POST /student/exams/:id/start` rejected them. | Added pre-readiness `startTime`/`endTime` window checks on `StudentPortal.jsx` exam cards to display `Closed / Expired` or `Scheduled` and disable `Start Examination` before readiness. | `frontend/src/features/student/StudentPortal.jsx` | **PASS** |
| **Student Academic Calendar (`Internal server error`)** | `getAuthorizedCalendarEvents` queried `e.department` and `e.semester` on `exams`, but the `exams` table uses `department_id` and has no `semester`/`section` columns (`SQLITE_ERROR: no such column: e.department`). | Updated `getAuthorizedCalendarEvents` and `/v3/calendar/conflicts` to use `e.department_id`. | `backend/src/routes/v3Routes.js` | **PASS** |
| **Admin Academic Intelligence (`Internal server error`)** | `GET /v3/admin/academic-intelligence` queried a nonexistent `attempts` table and nonexistent `r.passed` / `r.max_score` columns. | Rewrote query to use `results r` (`r.deleted_at IS NULL`), `r.total_marks AS max_score`, and derive `passed` from `r.status`. | `backend/src/routes/v3Routes.js` | **PASS** |
| **Approval Centre Pending Results** | `GET /v3/admin/approvals` queried nonexistent `attempts` table. | Updated query to use `results r` (`r.deleted_at IS NULL`). | `backend/src/routes/v3Routes.js` | **PASS** |

## 2. Automated Test & Build Results
- **Backend Automated Tests**: `node --test backend\tests\day1.test.js backend\tests\v3.test.js` — **4/4 passed** (Health check, Admin/Student login & RBAC, Admin user management & faculty isolation, Announcements/Tickets/System Health).
- **Frontend Production Build**: `cd frontend; npm run build` (`vite build`) — **succeeded in 1.27s**.

## 3. Manual Verification Requirements
- **MANUAL TEST REQUIRED**: Physical webcam & microphone readiness, MediaPipe FaceLandmarker liveness verification, Electron desktop fullscreen, Capacitor Android APK, and external mobile QR verification (`/?verify=<token>`).

## 4. Startup Commands (Windows PowerShell)
- **Backend**: `cd backend; npm start`
- **Frontend (Browser)**: `cd frontend; npm run dev`
- **Frontend Production Build (for Electron)**: `cd frontend; npm run build`
