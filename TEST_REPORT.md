# RemoteExam — Day 1 Test Report

| Test | Status | Details |
| --- | --- | --- |
| SQLite Schema & JSON Migration | **Passed** | Migrated `2` users, `2` exams, `6` questions, `6` attempts, `6` results |
| `node --test backend/tests/day1.test.js backend/tests/day3.test.js backend/tests/day4.test.js backend/tests/day5.test.js frontend/src/proctoring/livenessAlgorithms.test.js` | **Passed (9/9)** | Day 1–5 backend + synthetic EAR blink & head pose tests |
| `npm run build` (`frontend/`) | **Passed** | `vite build` completed in `669ms` |
| `npm run lint` (`frontend/`) | **Failed (14 issues)** | 4 errors, 10 warnings in `frontend/src/App.jsx` (vendor files excluded) |
| Interactive Browser / Webcam / Electron | **Not Tested** | Headless environment; manual testing required on Windows laptop |
