# RemoteExam 3.5 — Final Feature Inventory & Release Guide

## 1. Verified Feature Matrix

| Feature | Backend | Frontend | Database | Automated Tests | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Role-Based Auth (Admin, Faculty, Student) | `auth.js`, `v2Routes.js` | `LoginPage.jsx`, `App.jsx` | `users` (SQLite) | `day1.test.js` | Verified |
| Admin Smart Workspace & Quick Actions | `day2Routes.js` | `AdminPortal.jsx` | `users`, `exams`, `attempts` | `day1.test.js` | Verified |
| Student Personalized Home, Results & Profile | `day3Routes.js`, `v3Routes.js` | `StudentPortal.jsx` | `student_preferences`, `student_feedback` | `v3.test.js` | Verified |
| Smart Academic Calendar & ICS Export | `v3Routes.js` | `AcademicCalendar.jsx` | `academic_calendar_events`, `exams` | Build + Route | Implemented (Awaiting UI E2E) |
| Centralized Approval Centre | `v3Routes.js` | `ApprovalCentre.jsx` | `attempts`, `profile_correction_requests`, `support_tickets` | Build + Route | Implemented (Awaiting UI E2E) |
| Academic Intelligence Engine | `v3Routes.js` | `AcademicIntelligence.jsx` | `attempts`, `results`, `exams`, `subjects` | Build + Route | Implemented (Awaiting UI E2E) |
| Digital Student Identity & Document Wallet | `v3Routes.js` | `DocumentWallet.jsx` | `academic_documents` | Build + Route | Implemented (Awaiting UI E2E) |
| QR-Verifiable Academic Documents | `v3Routes.js` | `PublicVerifyPage.jsx` | `academic_documents` (`verification_token`, `integrity_hash`) | Build + Route | Implemented (Awaiting Physical Scan) |
| Accessibility & Personalization | `v3Routes.js` | `index.css`, `DashboardLayout.jsx`, `StudentPortal.jsx` | `student_preferences` | Build | Verified |
| Announcements, Support Tickets & Backups | `v3Routes.js` | `AdminPortal.jsx`, `StudentPortal.jsx` | `announcements`, `support_tickets` | `v3.test.js` | Verified |

## 2. Local Startup Instructions
1. **Backend**: `cd backend && npm start` (runs on port `5000`).
2. **Frontend**: `cd frontend && npm run dev` (runs on port `5173`).
3. **Production Build**: `cd frontend && npm run build`.
4. **Automated Tests**: `node --test backend\tests\day1.test.js backend\tests\v3.test.js`.

## 3. Manual Verification Checklist
- Physical webcam & microphone readiness + MediaPipe FaceLandmarker liveness verification.
- Electron desktop fullscreen & Capacitor Android APK live camera/network testing.
- Public QR verification URL (`/?verify=<token>`) scanned from a mobile device on the same LAN/HTTPS host.

## 4. Known Limitations
- Public QR verification requires a LAN-accessible or HTTPS production host (not `localhost`) when scanned from an external phone.
- Local SHA-256 file verification compares against the canonical issuance record hash stored at issuance time.
