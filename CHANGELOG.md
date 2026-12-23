# Changelog

## Day 7 (2026-12-22)
- Installed Capacitor `9.2.0` (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`) and generated `frontend/android/`.
- Built Android debug APK (`frontend/android/app/build/outputs/apk/debug/app-debug.apk`).
- Created `delivery/` package with `RemoteExam-debug.apk`, user guides, installation guide, deployment guide, and final test report.

## Day 6 (2026-12-21)
- Added Analytics & Reports tab (with CSV export and Print/PDF) to `frontend/src/features/faculty/FacultyPortal.jsx`.
- Created `frontend/capacitor.config.json` (`com.remoteexam.app`).
- Created `ANDROID_SETUP.md`, `APK_BUILD_GUIDE.md`, `DEPLOYMENT_GUIDE.md`, and `MOBILE_TESTING_GUIDE.md`.

## Day 5 (2026-12-21)
- Added `proctoring_reviews` table and `backend/src/routes/day5Routes.js` (examination analytics, question-level analytics, proctoring reports, faculty review workflow, CSV export with formula injection protection).
- Added `backend/tests/day5.test.js` (9/9 tests passing).

## Day 4 (2026-12-21)
- Added `liveness_challenges` table and `backend/src/routes/day4Routes.js` (randomized liveness challenges, replay prevention, centralized proctoring events with deduplication, faculty proctoring summary).
- Created `frontend/src/proctoring/livenessAlgorithms.js` and `frontend/src/proctoring/useAudioMonitor.js`.
- Added `backend/tests/day4.test.js` and `frontend/src/proctoring/livenessAlgorithms.test.js`.
- Created `AI_PROCTORING.md`.

## Day 3 (2026-12-21)
- Added `backend/src/routes/day3Routes.js` with student eligibility, server-controlled timer, attempt recovery, answer saving, idempotent submission with negative marking, SSE real-time stream, and faculty live control.
- Extended `exam_attempts` schema in `backend/src/database/sqlite.js`.
- Added Live Exam Control tab to `frontend/src/features/faculty/FacultyPortal.jsx`.
- Added `backend/tests/day3.test.js` (all 4 test suites passing).

## Day 2 (2026-12-21)
- Extended SQLite schema with `question_bank` and advanced `exams` configuration columns (`backend/src/database/sqlite.js`).
- Added `backend/src/routes/day2Routes.js` for Admin overview, Department/Subject management, Faculty overview, Question Bank, 6-step Exam Wizard, and Result publication.
- Created `frontend/src/layouts/DashboardLayout.jsx`, `frontend/src/features/admin/AdminPortal.jsx`, and `frontend/src/features/faculty/FacultyPortal.jsx`.
- Wired role-based routing for `admin` and `faculty` in `frontend/src/App.jsx`.

## Day 1 (2026-12-21)
- Added native `node:sqlite` database (`backend/src/database/sqlite.js`) and JSON-to-SQLite migration (`backend/src/database/migrateFromJson.js`).
- Added 3-role RBAC (`admin`, `faculty`, `student`), login rate limiting, and JWT expiration (`backend/src/middleware/auth.js`, `backend/src/config/auth.js`).
- Added v2 API routes for user, department, subject, and faculty ownership management (`backend/src/routes/v2Routes.js`).
- Added `frontend/src/config/api.js` and `frontend/src/utils/platform.js` for Android/Capacitor readiness.
- Updated `frontend/index.html` title to `RemoteExam` and `frontend/eslint.config.js` ignore rules.
- Added `backend/tests/day1.test.js` and Day 1 documentation files.
