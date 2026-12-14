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

| Table                   | Stage | Purpose                                                                                                                                                                  |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `organization_settings` | 1     | Single row (id = 1, enforced by CHECK). `max_active_users` = 10, `default_timezone` = `Asia/Kolkata`, organisation name.                                                 |
| `users`                 | 2     | Accounts. Argon2id `password_hash`, `role` (ADMIN, MEMBER), `is_active`, `must_change_password`, timezone, `password_changed_at`. Never deleted, only deactivated.       |
| `refresh_tokens`        | 2     | SHA-256 hash of each refresh token, its family (for reuse detection), expiry and revocation.                                                                             |
| `activity_logs`         | 2     | Append-only audit trail: actor, action, entity, before/after, metadata, and `project_id` (Stage 3) for the Project Activity feed.                                        |
| `projects`              | 3     | `key` (unique, never changes), name, description, owner, priority, status, `status_before_archive`, start/target dates, creator, `archived_at`. Archived, never deleted. |
| `project_members`       | 3     | Membership history: who was added and removed, by whom and when. A current member has `removed_at` NULL.                                                                 |
| `milestones`            | 3     | Title, description, due date, status (PLANNED, IN_PROGRESS, COMPLETED), `completed_at`.                                                                                  |

### Database safeguards

| Rule                                          | How                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------ |
| At most one active Admin                      | Partial unique index on `users(role) WHERE role = 'ADMIN' AND is_active`             |
| Emails stored in lower case                   | CHECK `email = lower(email)`                                                         |
| Deactivation is consistent                    | CHECK `is_active` agrees with `deactivated_at`                                       |
| Audit trail cannot change                     | Triggers reject UPDATE, DELETE and TRUNCATE on `activity_logs`                       |
| 10 active accounts                            | Checked in a transaction that locks the `organization_settings` row                  |
| Project key format                            | CHECK `key ~ '^[A-Z][A-Z0-9]{1,9}$'`                                                 |
| Target date not before start date             | CHECK on `projects`                                                                  |
| Archived means `archived_at` is set           | CHECK `(status = 'ARCHIVED') = (archived_at IS NOT NULL)`                            |
| One current membership per person and project | Partial unique index `project_members(project_id, user_id) WHERE removed_at IS NULL` |
| Completed milestones have a completion time   | CHECK `(status = 'COMPLETED') = (completed_at IS NOT NULL)`                          |

### Planned

| Table                                                                                                             | Stage |
| ----------------------------------------------------------------------------------------------------------------- | ----- |
| tasks, task_assignees, task_assignment_history, task_updates, task_comments, task_reviews                         | 4     |
| work_logs                                                                                                         | 5     |
| attachments, announcements, announcement_recipients, conversations, conversation_members, messages, notifications | 6     |

The planned columns and constraints are listed in the planning document's "Database outline" section.
