# RemoteExam — Database Design (SQLite)

- **Engine:** Node.js built-in `node:sqlite` (`DatabaseSync`), WAL mode enabled, `PRAGMA foreign_keys = ON`.
- **Database File:** `backend/data/remoteexam.db` (configurable via `DB_PATH` env var).
- **Backup:** `backend/data/database.backup.json` and `backend/data/database.json` preserved.

## Tables
1. `schema_migrations` (`version`, `name`, `applied_at`)
2. `departments` (`id`, `name`, `code`, `created_at`)
3. `subjects` (`id`, `name`, `code`, `department_id`, `created_at`)
4. `users` (`id`, `name`, `email`, `password_hash`, `role` IN `('admin','faculty','student')`, `department_id`, `subject_ids_json`, `status` IN `('active','inactive')`, `created_at`, `updated_at`)
5. `exams` (`id`, `title`, `description`, `duration_minutes`, `type`, `status`, `is_published`, `created_by`, `department_id`, `subject_id`, `created_at`, `updated_at`)
6. `questions` (`id`, `exam_id`, `question_text`, `options_json`, `correct_answer`, `marks`, `created_by`, `created_at`)
7. `exam_assignments` (`id`, `exam_id`, `student_id`, `department_id`, `assigned_by`, `assigned_at`)
8. `exam_attempts` (`id`, `exam_id`, `student_id`, `status`, `started_at`, `submitted_at`, `expires_at`, `focus_violations`, `security_events_json`)
9. `student_answers` (`id`, `attempt_id`, `question_id`, `selected_answer`, `updated_at`)
10. `proctoring_events` (`id`, `attempt_id`, `exam_id`, `student_id`, `event_type`, `details_json`, `created_at`)
11. `results` (`id`, `submission_id`, `attempt_id`, `exam_id`, `student_id`, `score`, `total_marks`, `percentage`, `status`, `published`, `submitted_at`)
12. `audit_logs` (`id`, `actor_id`, `actor_role`, `action`, `target_type`, `target_id`, `details_json`, `created_at`)
13. `system_settings` (`key`, `value`, `updated_at`)
