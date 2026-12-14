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

| Table                   | Stage | Purpose                                                                                                                                                                |
| ----------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `organization_settings` | 1     | Single row (id = 1, enforced by CHECK). `max_active_users` = 10, `default_timezone` = `Asia/Kolkata`, organisation name. Created with defaults by the first migration. |

### Planned

| Table                                                                                                             | Stage    |
| ----------------------------------------------------------------------------------------------------------------- | -------- |
| users, refresh_tokens                                                                                             | 2        |
| projects, project_members, milestones                                                                             | 3        |
| tasks, task_assignees, task_assignment_history, task_updates, task_comments, task_reviews                         | 4        |
| work_logs                                                                                                         | 5        |
| attachments, announcements, announcement_recipients, conversations, conversation_members, messages, notifications | 6        |
| activity_logs (audit, append-only)                                                                                | 2 onward |

The planned columns and constraints are listed in the planning document's "Database outline" section.
