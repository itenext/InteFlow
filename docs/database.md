# InteFlow database

PostgreSQL, accessed only by the backend through Prisma ORM 7.

- Schema: `apps/backend/prisma/schema.prisma`
- Migrations: `apps/backend/prisma/migrations/` (always committed)
- Prisma config: `apps/backend/prisma.config.ts` (reads `DATABASE_URL` from the root `.env`)
- Generated client: `apps/backend/src/generated/prisma/` (not committed; created by `prisma generate`, which runs automatically before build, dev and tests)

## Conventions

- Table and column names in `snake_case` (`@@map` / `@map`); Prisma model fields in `camelCase`.
- Primary keys: UUID (except the single-row `organization_settings`).
- Timestamps: `timestamptz`, stored in UTC.
- Important records are archived or soft-deleted, not deleted.
- Rules that must never break get a database constraint as well as a code check.

## Making a schema change

```bash
# 1. Edit apps/backend/prisma/schema.prisma
# 2. Create and apply a migration with a descriptive name
npm run db:migrate -- --name add_projects_table
# 3. Commit schema.prisma and the new folder in prisma/migrations
```

To add raw SQL (CHECK constraints, partial indexes), create the migration with `--create-only`, edit its `migration.sql`, then run `npm run db:migrate` again.

Production applies migrations with `npm run prisma:deploy -w @inteflow/backend` (never `migrate dev` and never `migrate reset` against production).

## Tables

### Built

| Table                     | Stage | Purpose                                                                                                                                                                                                                                                          |
| ------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `organization_settings`   | 1     | Single row (id = 1, enforced by CHECK). `max_active_users` = 10, `default_timezone` = `Asia/Kolkata`, organisation name.                                                                                                                                         |
| `users`                   | 2     | Accounts. Argon2id `password_hash`, `role` (ADMIN, MEMBER), `is_active`, `must_change_password`, timezone, `password_changed_at`. Never deleted, only deactivated.                                                                                               |
| `refresh_tokens`          | 2     | SHA-256 hash of each refresh token, its family (for reuse detection), expiry and revocation.                                                                                                                                                                     |
| `activity_logs`           | 2     | Append-only audit trail: actor, action, entity, before/after, metadata, and `project_id` (Stage 3) for the Project Activity feed.                                                                                                                                |
| `projects`                | 3     | `key` (unique, never changes), name, description, owner, priority, status, `status_before_archive`, start/target dates, creator, `archived_at`. Archived, never deleted.                                                                                         |
| `project_members`         | 3     | Membership history: who was added and removed, by whom and when. A current member has `removed_at` NULL.                                                                                                                                                         |
| `milestones`              | 3     | Title, description, due date, status (PLANNED, IN_PROGRESS, COMPLETED), `completed_at`.                                                                                                                                                                          |
| `tasks`                   | 4     | Per-project `number` (ref = key-number), title, description, status, `status_before_hold`, priority, start/due dates, estimate, `progress_pct`, `submitted_at`, `completed_at`, `completed_by_review_id`, milestone. `projects.task_sequence` hands out numbers. |
| `task_assignees`          | 4     | Current assignees: one task, many people (primary key task + user).                                                                                                                                                                                              |
| `task_assignment_history` | 4     | Every assignee added or removed, by whom and when.                                                                                                                                                                                                               |
| `task_updates`            | 4     | Progress reports per assignee: summary, percentage, blocker.                                                                                                                                                                                                     |
| `task_comments`           | 4     | Comments, with `edited_at` and soft `deleted_at`.                                                                                                                                                                                                                |
| `task_reviews`            | 4     | Append-only review history: SUBMISSION, APPROVE, REQUEST_CHANGES, REOPEN, with the note.                                                                                                                                                                         |
| `work_logs`               | 5     | Daily work entries: user, `work_date`, project, optional task, summary, completed, next steps, blockers, `minutes_spent`.                                                                                                                                        |

### Database safeguards

| Rule                                          | How                                                                                                                                                      |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| At most one active Admin                      | Partial unique index on `users(role) WHERE role = 'ADMIN' AND is_active`                                                                                 |
| Emails stored in lower case                   | CHECK `email = lower(email)`                                                                                                                             |
| Deactivation is consistent                    | CHECK `is_active` agrees with `deactivated_at`                                                                                                           |
| Audit trail cannot change                     | Triggers reject UPDATE, DELETE and TRUNCATE on `activity_logs`                                                                                           |
| 10 active accounts                            | Checked in a transaction that locks the `organization_settings` row                                                                                      |
| Project key format                            | CHECK `key ~ '^[A-Z][A-Z0-9]{1,9}$'`                                                                                                                     |
| Target date not before start date             | CHECK on `projects`                                                                                                                                      |
| Archived means `archived_at` is set           | CHECK `(status = 'ARCHIVED') = (archived_at IS NOT NULL)`                                                                                                |
| One current membership per person and project | Partial unique index `project_members(project_id, user_id) WHERE removed_at IS NULL`                                                                     |
| Completed milestones have a completion time   | CHECK `(status = 'COMPLETED') = (completed_at IS NOT NULL)`                                                                                              |
| **Only an Admin review completes a task**     | CHECK `(status = 'COMPLETED')` ⇔ `completed_by_review_id` and `completed_at` set, plus a trigger that the review is an `APPROVE` review of the same task |
| Review history cannot change                  | Triggers reject UPDATE, DELETE and TRUNCATE on `task_reviews`                                                                                            |
| On Hold remembers where to return             | CHECK `(status = 'ON_HOLD') = (status_before_hold IS NOT NULL)`                                                                                          |
| Progress, dates and estimates are sane        | CHECKs: progress 0–100 (tasks and updates), due date not before start date, estimate > 0, task number > 0                                                |
| Work log time is sane                         | CHECK `minutes_spent` between 1 and 1440; the 24-hour daily total is checked in a transaction holding an advisory lock per user and day                  |
| Unique task refs                              | Unique index on `tasks(project_id, number)`                                                                                                              |

### Planned

| Table                                                                                                             | Stage |
| ----------------------------------------------------------------------------------------------------------------- | ----- |
| attachments, announcements, announcement_recipients, conversations, conversation_members, messages, notifications | 6     |

The planned columns and constraints are listed in the planning document's "Database outline" section.
