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

| Table                     | Stage | Purpose                                                                                                                                                                                                                                                     |
| ------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `organization_settings`   | 1     | Single row (id = 1, enforced by CHECK). `max_active_users` = 10, `default_timezone` = `Asia/Kolkata`, organisation name.                                                                                                                                    |
| `users`                   | 2     | Accounts. Argon2id `password_hash`, `role` (ADMIN, MEMBER), `is_active`, `must_change_password`, timezone, `password_changed_at`, `muted_notifications` (Stage 7: notification types the person turned off). Never deleted, only deactivated.               |
| `refresh_tokens`          | 2     | SHA-256 hash of each refresh token, its family (for reuse detection), expiry and revocation.                                                                                                                                                                |
| `activity_logs`           | 2     | Append-only audit trail: actor, action, entity, before/after, metadata, and `project_id` (Stage 3) for the Project Activity feed.                                                                                                                           |
| `projects`                | 3     | `key` (unique, never changes), name, description, owner, priority, status, `status_before_archive`, start/target dates, creator, `archived_at`. Archived, never deleted.                                                                                    |
| `project_members`         | 3     | Membership history: who was added and removed, by whom and when. A current member has `removed_at` NULL.                                                                                                                                                    |
| `milestones`              | 3     | Title, description, due date, status (PLANNED, IN_PROGRESS, COMPLETED), `completed_at`.                                                                                                                                                                     |
| `tasks`                   | 4     | Per-project `number` (ref = key-number), title, description, status, `status_before_hold`, priority, start/due dates, estimate, `submitted_at`, `completed_at`, `completed_by_review_id`, milestone. `projects.task_sequence` hands out numbers.            |
| `task_assignees`          | 4     | Current assignees: one task, many people (primary key task + user).                                                                                                                                                                                         |
| `task_assignment_history` | 4     | Every assignee added or removed, by whom and when.                                                                                                                                                                                                          |
| `task_updates`            | 4     | Progress reports per assignee: summary, percentage, blocker.                                                                                                                                                                                                |
| `task_comments`           | 4     | Comments, with `edited_at`, soft `deleted_at` and `mention_ids` (chat pack).                                                                                                                                                                                |
| `task_reviews`            | 4     | Append-only review history: SUBMISSION, APPROVE, REQUEST_CHANGES, REOPEN, with the note.                                                                                                                                                                    |
| `work_logs`               | 5     | Daily work entries: user, `work_date`, project, optional task, summary, completed, next steps, blockers, `minutes_spent`.                                                                                                                                   |
| `conversations`           | 6     | DIRECT (two people, `direct_key` = both ids sorted, unique) or PROJECT (one per project, `project_id` unique). `last_message_at` orders the list.                                                                                                           |
| `conversation_members`    | 6     | Who is in a direct conversation, and `last_read_at` for unread counts (for project conversations a row is created on first read; access follows project membership).                                                                                        |
| `messages`                | 6     | Body (max 4000), sender, soft delete with `deleted_by_id`. Chat pack: `parent_id` (thread reply, one level), `mention_ids` (people mentioned, checked against who can read the conversation).                                                               |
| `meetings`                | Meet  | Title, agenda, optional project, `starts_at` / `ends_at`, `video_url` (https only), organizer, minutes (with who and when last edited), `cancelled_at`, `reminder_sent_at`. Never deleted.                                                                  |
| `meeting_attendees`       | Meet  | Who is invited (primary key meeting + user) and their reply: PENDING, ACCEPTED, DECLINED.                                                                                                                                                                   |
| `meeting_action_items`    | Meet  | Follow-ups from the minutes: text, optional assignee and due date, and `task_id` (unique) once the Admin turned it into a task.                                                                                                                             |
| `doc_pages`               | Docs  | Project pages: project, optional parent page (tree, at most 3 levels), title, Markdown body (max 100,000), `mention_ids`, `version`, who created and last edited, soft delete with `deleted_by_id`.                                                         |
| `doc_revisions`           | Docs  | Every saved version of a page (unique page + version): title, body, who, when. Append-only: a trigger refuses updates and deletes.                                                                                                                          |
| `task_checklist_items`    | Tasks | Steps inside a task: text (max 300), position, `done_at` and `done_by_id` (set together), who added it.                                                                                                                                                     |
| `task_dependencies`       | Tasks | "Task is blocked by blocked_by" (primary key of both); same project and no cycles (checked by the server), not itself (CHECK).                                                                                                                              |
| `project_labels`          | Tasks | A project's labels: name (unique per project ignoring case), colour from a fixed set.                                                                                                                                                                       |
| `task_labels`             | Tasks | Labels on a task (primary key task + label).                                                                                                                                                                                                                |
| `task_watchers`           | Tasks | People following a task (primary key task + user).                                                                                                                                                                                                          |
| `message_reactions`       | Chat  | One row per message, person and emoji (primary key of all three).                                                                                                                                                                                           |
| `announcements`           | 6     | Admin announcements: DRAFT, PUBLISHED, ARCHIVED, `published_at`, optional `expires_at`.                                                                                                                                                                     |
| `announcement_recipients` | 6     | One row per Team Member at publishing, with `read_at`.                                                                                                                                                                                                      |
| `notifications`           | 6     | In-app notifications: type, entity (task, project, announcement, conversation, storage), title, actor, `read_at`. Kept 180 days.                                                                                                                            |
| `attachments`             | 6     | Files: `owner_type` and one owner column (task, project, message, announcement, task update), random `storage_key`, original name, type, size, uploader, `uploaded_at` (confirmed), soft delete, `purged_at` (removed from storage 30 days after deletion). |

Stage 7 migrations:

- `20261215063000_task_progress_per_person` drops `tasks.progress_pct` (and its CHECK). A shared task has no single overall percentage: each assignee's progress is their latest row in `task_updates`.
- `20261215063556_notification_reminders_and_preferences` adds the notification types `TASK_DUE_SOON`, `TASK_OVERDUE`, `TASK_UPDATE_POSTED`, `MESSAGE_RECEIVED` and the column `users.muted_notifications`.

Reports read the existing tables; Stage 7 adds no report tables.

Chat pack migration (before going live):

- `20261216075320_mentions_threads_reactions` adds `messages.parent_id` (with an index on `parent_id, created_at`), `messages.mention_ids`, `task_comments.mention_ids`, the table `message_reactions` and the notification type `MENTIONED`.

Meetings migrations (before going live):

- `20261216081024_meetings` adds the tables `meetings`, `meeting_attendees`, `meeting_action_items`, the enum `MeetingResponse` and the notification types `MEETING_INVITED`, `MEETING_UPDATED`, `MEETING_CANCELLED`, `MEETING_REMINDER`.
- `20261216081034_meetings_checks` adds CHECKs: a meeting ends after it starts, titles and action items are not blank, video links start with `https://`.

Better tasks migrations (before going live):

- `20261216121800_better_tasks` adds `tasks.recurrence` (enum `TaskRecurrence`: DAILY, WEEKLY, MONTHLY), `tasks.recurred_from_id` (unique: a task has at most one next occurrence), the tables `task_checklist_items`, `task_dependencies`, `project_labels`, `task_labels`, `task_watchers` and the notification type `TASK_UNBLOCKED`.
- `20261216121801_better_tasks_checks` adds CHECKs (checklist text not blank and "done" fields set together, a task does not block itself, label names not blank and colours from the set, a repeating task has a due date, a task does not repeat from itself) and the unique index on `project_labels (project_id, lower(name))`.

Project docs migrations (before going live):

- `20261216113356_project_docs` adds the tables `doc_pages` and `doc_revisions`.
- `20261216113359_project_docs_checks` adds CHECKs (title not blank, body at most 100,000 characters, version at least 1, a page is not its own parent, `deleted_at` and `deleted_by_id` set together) and the trigger `doc_revisions_no_update_delete`, which keeps page history append-only.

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
| Progress, dates and estimates are sane        | CHECKs: progress 0–100 (task updates), due date not before start date, estimate > 0, task number > 0                                                     |
| Work log time is sane                         | CHECK `minutes_spent` between 1 and 1440; the 24-hour daily total is checked in a transaction holding an advisory lock per user and day                  |
| Conversation shape                            | CHECK: DIRECT has `direct_key` and no project; PROJECT has `project_id` and no `direct_key`; both unique                                                 |
| Messages and files are sane                   | CHECKs: message body at most 4000 characters; file size 1 byte to 25 MB; a file has at most one owner, matching `owner_type`                             |
| Deletions record who did them                 | CHECK `(deleted_at IS NULL) = (deleted_by_id IS NULL)` on `messages` and `attachments`                                                                   |
| Drafts are never "published"                  | CHECK `(status = 'DRAFT') = (published_at IS NULL)` on `announcements`                                                                                   |
| Unique task refs                              | Unique index on `tasks(project_id, number)`                                                                                                              |

All tables from the planning document's "Database outline" now exist. Every project got its project conversation when the Stage 6 migration ran.
