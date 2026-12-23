# RemoteExam — API Documentation (Day 1)

## Authentication
- `POST /api/login` — Rate-limited login (`studentId`/`userId`, `password`). Returns `{ token, student }`.
- `GET /api/auth/me` — Returns authenticated user profile (`Bearer <token>`).
- `POST /api/auth/logout` — Logs logout audit event.
- `GET /api/auth/demo-accounts` — Returns demo hints only when `ENABLE_DEMO_MODE=true` and `NODE_ENV !== 'production'`.

## Admin User, Department & Subject Management (`role: admin`)
- `GET /api/admin/users?search=&role=&status=&departmentId=`
- `POST /api/admin/users` — Create `admin`, `faculty`, or `student` user.
- `PATCH /api/admin/users/:userId` — Update user details, role, department, subjects, status.
- `PATCH /api/admin/users/:userId/status` — Activate/deactivate user (`active` / `inactive`).
- `GET /api/admin/departments`, `POST /api/admin/departments`
- `GET /api/admin/subjects`, `POST /api/admin/subjects`

## Faculty Endpoints (`role: faculty | admin`)
- `GET /api/faculty/exams` — Lists exams owned by the faculty member (or all for admin).
- `POST /api/faculty/exams` — Creates an exam owned by `req.user.id`.
- `GET /api/faculty/exams/:examId/attempts` — Returns attempts (403 if faculty does not own the exam).
- `GET /api/faculty/results` — Returns results for exams owned by the faculty member.
