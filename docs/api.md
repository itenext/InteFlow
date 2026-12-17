# InteFlow API

- Base URL (local): `http://localhost:4000/api/v1`
- Through the frontend: `http://localhost:3000/api/v1` (forwarded by Next.js)
- Interactive docs (Swagger UI, non-production only): `http://localhost:4000/api/docs`
- OpenAPI JSON: `http://localhost:4000/api/docs-json`

## Response format

Success:

```json
{
  "success": true,
  "data": { "...": "..." },
  "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 }
}
```

`meta` is present only on paginated lists.

Error:

```json
{
  "success": false,
  "error": {
    "statusCode": 400,
    "code": "BAD_REQUEST",
    "message": "Validation failed",
    "details": ["title must be a string"]
  },
  "path": "/api/v1/tasks",
  "timestamp": "2026-12-14T08:00:00.000Z"
}
```

The TypeScript types for both shapes are in `packages/shared/src/api.ts`.

## Authentication

Every endpoint needs `Authorization: Bearer <access token>` unless marked Public. The access token (15 minutes) comes from `login` or `refresh`. The refresh token is an httpOnly cookie (`inteflow_rt`); `refresh` and `logout` also require the header `x-inteflow-client: web`. A user holding a temporary password can only call `me`, `change-password` and `logout` until they choose a new password.

Permission rules are enforced here, in the API. A Team Member asking for a project they are not a member of gets **404**, so a private project's existence is not revealed. Admin-only routes return **403** to Team Members.

## Endpoints

### Health (Stage 1)

| Method | Path      | Auth   | Description                                                                                                          |
| ------ | --------- | ------ | -------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health` | Public | API version, environment, uptime and database status. `status` is `ok` when PostgreSQL answers, `degraded` when not. |

### Auth (Stage 2)

| Method | Path                    | Auth      | Description                                                                                                                      |
| ------ | ----------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/auth/login`           | Public    | `{ email, password, rememberMe? }`. Returns `{ accessToken, expiresIn, user }` and sets the cookie. Rate limited per IP + email. |
| POST   | `/auth/refresh`         | Public    | Rotates the refresh cookie and returns a new session. Reusing an old cookie ends the whole session family.                       |
| POST   | `/auth/logout`          | Public    | Revokes the refresh token and clears the cookie.                                                                                 |
| GET    | `/auth/me`              | Signed in | The signed-in user.                                                                                                              |
| POST   | `/auth/change-password` | Signed in | `{ currentPassword, newPassword }`. Signs out other sessions.                                                                    |

### Users (Stage 2)

| Method | Path                           | Auth          | Description                                                                                                       |
| ------ | ------------------------------ | ------------- | ----------------------------------------------------------------------------------------------------------------- |
| GET    | `/users`                       | Admin         | List accounts. Query: `status` (active, inactive, all), `search`, `page`, `pageSize`.                             |
| GET    | `/users/directory`             | Signed in     | Active teammates: id, name and role only.                                                                         |
| GET    | `/users/usage`                 | Admin         | Active accounts used and the limit (10).                                                                          |
| PATCH  | `/users/me`                    | Signed in     | Own name and timezone.                                                                                            |
| POST   | `/users`                       | Admin         | Create a Team Member. Returns a one-time temporary password. 409 when the email exists; 400 at the account limit. |
| GET    | `/users/:id`                   | Admin or self | One account (404 for anyone else's).                                                                              |
| PATCH  | `/users/:id`                   | Admin         | Edit name, email, timezone, joining date.                                                                         |
| POST   | `/users/:id/deactivate`        | Admin         | Blocks sign-in and ends sessions. History is kept.                                                                |
| POST   | `/users/:id/reactivate`        | Admin         | Fails at the account limit.                                                                                       |
| POST   | `/users/:id/reset-credentials` | Admin         | New one-time temporary password; ends the member's sessions.                                                      |

### Projects (Stage 3)

Read routes return only projects the caller can see: the Admin sees all; a Team Member sees projects they are a current member of. Changes are Admin only. Archived projects are read-only until restored. Dates are `YYYY-MM-DD`.

| Method | Path                                    | Auth         | Description                                                                                                                                                                                                 |
| ------ | --------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/projects`                             | Signed in    | List. Query: `search` (name or key), `status`, `priority`, `archived` (`exclude` default, `only`, `include`), `sort` (`updated`, `name`, `targetDate`, `priority`, `created`), `order`, `page`, `pageSize`. |
| POST   | `/projects`                             | Admin        | `{ name, key, ownerId, description?, priority?, status?, startDate?, targetDate?, memberIds? }`. The owner becomes a member. 409 when the key exists.                                                       |
| GET    | `/projects/:id`                         | Member/Admin | Project detail, with `canManage`.                                                                                                                                                                           |
| PATCH  | `/projects/:id`                         | Admin        | Any field except `key` (which never changes). A new owner is added as a member. `ARCHIVED` cannot be set here.                                                                                              |
| POST   | `/projects/:id/archive`                 | Admin        | Hides it from default lists and makes it read-only.                                                                                                                                                         |
| POST   | `/projects/:id/unarchive`               | Admin        | Restores the status it had before.                                                                                                                                                                          |
| GET    | `/projects/:id/members`                 | Member/Admin | Current members, owner first. Emails are included for the Admin only.                                                                                                                                       |
| POST   | `/projects/:id/members`                 | Admin        | `{ userIds }` (active accounts). Existing members are skipped.                                                                                                                                              |
| DELETE | `/projects/:id/members/:userId`         | Admin        | Ends the membership (history kept). The owner cannot be removed.                                                                                                                                            |
| GET    | `/projects/:id/milestones`              | Member/Admin | Ordered by due date, undated last.                                                                                                                                                                          |
| POST   | `/projects/:id/milestones`              | Admin        | `{ title, description?, dueDate?, status? }`.                                                                                                                                                               |
| PATCH  | `/projects/:id/milestones/:milestoneId` | Admin        | Completing sets `completedAt`; reopening clears it.                                                                                                                                                         |
| DELETE | `/projects/:id/milestones/:milestoneId` | Admin        | 204. The activity feed keeps a record.                                                                                                                                                                      |
| GET    | `/projects/:id/activity`                | Member/Admin | Paginated feed, newest first, each with a readable `summary` (e.g. "added Priya Sharma").                                                                                                                   |

### Tasks (Stage 4)

A task is visible to the Admin and to current members of its project; anyone else gets 404. Status never changes through `PATCH`: it changes only through the workflow routes below, decided by `apps/backend/src/tasks/task-state-machine.ts`. **Only an Admin review (`APPROVE`) completes a task**, and the database rejects `COMPLETED` without that review. Every task response includes `allowedActions`, the actions the caller may take now.

| Method | Path                             | Auth            | Description                                                                                                                                                                                                                                                                                        |
| ------ | -------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/tasks`                         | Signed in       | List. Query: `search` (title or ref such as `WEB-12`), `projectId`, `milestoneId`, `status`, `scope` (`open` = not Completed), `priority`, `assigneeId` (a user id or `me`), `overdue=true`, `sort` (`updated`, `due`, `priority`, `created`), `page`, `pageSize`.                                 |
| POST   | `/tasks`                         | Admin           | `{ projectId, title, description?, priority?, startDate?, dueDate?, estimateHours?, milestoneId?, assigneeIds? }`. Assignees must be active Team Members of the project. The ref is `<project key>-<number>`.                                                                                      |
| GET    | `/tasks/:id`                     | Project member  | Task detail with assignees (each with their latest progress) and `allowedActions`.                                                                                                                                                                                                                 |
| PATCH  | `/tasks/:id`                     | Admin           | Edit details (not status). Not allowed once Completed.                                                                                                                                                                                                                                             |
| PUT    | `/tasks/:id/assignees`           | Admin           | `{ userIds }`: the full assignee list. Changes are kept in the assignment history.                                                                                                                                                                                                                 |
| POST   | `/tasks/:id/start`               | Assignee        | To Do → In Progress.                                                                                                                                                                                                                                                                               |
| POST   | `/tasks/:id/submit-review`       | Assignee        | `{ summary }`. In Progress or Revision Required → In Review.                                                                                                                                                                                                                                       |
| POST   | `/tasks/:id/review`              | Admin           | `{ decision: "APPROVE" \| "REQUEST_CHANGES", feedback }`. In Review → Completed, or → Revision Required (feedback required). The task row is locked, so two reviews at once cannot both apply.                                                                                                     |
| POST   | `/tasks/:id/reopen`              | Admin           | `{ reason }`. Completed → Revision Required.                                                                                                                                                                                                                                                       |
| POST   | `/tasks/:id/hold`                | Admin           | `{ reason? }`. Any open status → On Hold.                                                                                                                                                                                                                                                          |
| POST   | `/tasks/:id/resume`              | Admin           | On Hold → the status it had before.                                                                                                                                                                                                                                                                |
| GET    | `/tasks/:id/reviews`             | Project member  | Submissions, approvals, change requests and reopenings (append-only).                                                                                                                                                                                                                              |
| GET    | `/tasks/:id/assignment-history`  | Project member  | Who was assigned or unassigned, by whom and when.                                                                                                                                                                                                                                                  |
| GET    | `/tasks/:id/updates`             | Project member  | Progress updates, newest first.                                                                                                                                                                                                                                                                    |
| POST   | `/tasks/:id/updates`             | Assignee        | `{ summary, progressPct, blocker? }`. Each assignee has their own progress (their latest report); a shared task has no averaged overall percentage. Task lists and details return `assignees[].progressPct` (null before a first report, 100 once approved). Posting an update notifies the Admin. |
| GET    | `/tasks/:id/comments`            | Project member  | Comments, oldest first (deleted ones show as deleted).                                                                                                                                                                                                                                             |
| GET    | `/tasks/:id/people`              | Project member  | Who can be @mentioned on the task: active Admins and current project members.                                                                                                                                                                                                                      |
| POST   | `/tasks/:id/comments`            | Project member  | `{ body, mentionIds? }`. Mentioned people who cannot see the task are dropped; the rest get a "mentioned you" notification instead of "commented". Comments return `mentions: { id, name }[]`.                                                                                                     |
| PATCH  | `/tasks/:id/comments/:commentId` | Author          | `{ body, mentionIds? }`. Edit your own comment; only people newly mentioned are notified.                                                                                                                                                                                                          |
| DELETE | `/tasks/:id/comments/:commentId` | Author or Admin | Soft delete (recorded in the audit log).                                                                                                                                                                                                                                                           |

Related rules: a project member who still has open tasks in a project cannot be removed from it, and a milestone with tasks cannot be deleted. Tasks of archived projects are read-only.

### Checklists, links, labels, watching and repeating tasks (before going live)

Task create and edit also take `recurrence` (`DAILY`, `WEEKLY`, `MONTHLY` or `null`; needs a due date) and, on create, `labelIds`. `GET /tasks` takes `labelId`. Task lists include `labels`, `checklist` (`{ done, total }` or null), `blocked` and `recurrence`; a task's detail adds `checklistItems`, `blockedBy`, `blocking`, `watchers`, `watching`, `recurredFrom` and `nextOccurrence`.

| Method | Path                               | Auth                     | Description                                                                                                                                       |
| ------ | ---------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/tasks/:id/checklist`             | Assignees, Admin         | `{ text }` (max 300; 50 items per task). Not on Completed tasks or archived projects.                                                             |
| PATCH  | `/tasks/:id/checklist/:itemId`     | Assignees, Admin         | `{ text?, done? }`. Ticking records who and when.                                                                                                 |
| DELETE | `/tasks/:id/checklist/:itemId`     | Assignees, Admin         | Removes an item.                                                                                                                                  |
| POST   | `/tasks/:id/blocked-by`            | Admin                    | `{ taskId }`: this task waits on another task of the same project. Refuses itself, duplicates (409) and cycles.                                   |
| DELETE | `/tasks/:id/blocked-by/:blockerId` | Admin                    | Removes the link.                                                                                                                                 |
| PUT    | `/tasks/:id/labels`                | Admin                    | `{ labelIds }`: the full list (labels of the task's project, at most 10).                                                                         |
| PUT    | `/tasks/:id/watch`                 | Anyone who sees the task | Watch: you get its comments and review results (approved, changes requested, reopened).                                                           |
| DELETE | `/tasks/:id/watch`                 | Anyone who sees the task | Stop watching.                                                                                                                                    |
| GET    | `/projects/:projectId/labels`      | Can see the project      | The project's labels.                                                                                                                             |
| POST   | `/projects/:projectId/labels`      | Admin                    | `{ name, color }`. Names are unique per project (ignoring case, 409); colours: gray, red, orange, amber, emerald, sky, royal, violet. At most 30. |
| PATCH  | `/labels/:id`                      | Admin                    | `{ name, color }`.                                                                                                                                |
| DELETE | `/labels/:id`                      | Admin                    | Deletes it and removes it from its tasks.                                                                                                         |

When a task is approved, people on tasks that were waiting only on it get `TASK_UNBLOCKED` (can be muted). When a repeating task is approved, the next one is created once: same project, title, description, priority, milestone, estimate, labels and checklist (unticked), dates moved by a day, week or month (the 31st falls on the last day of shorter months), assignees who are still active members. Its people get `TASK_ASSIGNED`.

### Calendar (Stage 4)

| Method | Path        | Auth      | Description                                                                                                                                        |
| ------ | ----------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/calendar` | Signed in | `from`, `to` (`YYYY-MM-DD`, at most 62 days), `projectId?`. Task due dates and milestones of active projects the caller can see, with `isOverdue`. |

### Work logs (Stage 5)

Each person logs only their own work; the author comes from the session, never from the request. Logging time never changes a task's status or progress.

| Method | Path                | Auth      | Description                                                                                                                                                                                                                                                      |
| ------ | ------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/work-logs`        | Signed in | List, newest day first. Query: `from`, `to` (`YYYY-MM-DD`), `projectId`, `page`, `pageSize`. Members see only their own logs; the Admin can also filter by `userId`.                                                                                             |
| GET    | `/work-logs/totals` | Admin     | `from`, `to` (at most 92 days), `projectId?`. Minutes, entries, days and blockers per active Team Member, including people who logged nothing.                                                                                                                   |
| POST   | `/work-logs`        | Signed in | `{ workDate, projectId, taskId?, summary, completed?, nextSteps?, blockers?, minutesSpent }`. Date: today or up to 7 days back in the organisation timezone. The project must be visible and not archived; the task must belong to it. At most 24 hours per day. |
| PATCH  | `/work-logs/:id`    | Author    | Same fields, within the 7-day window. Others get 404 (Admin 403).                                                                                                                                                                                                |
| DELETE | `/work-logs/:id`    | Author    | Within the 7-day window. `204`; recorded in the audit log.                                                                                                                                                                                                       |

### Dashboard (Stage 5)

| Method | Path         | Auth      | Description                                                                                                                                                                                                               |
| ------ | ------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/dashboard` | Signed in | Live counts. Members: their assigned tasks (open, in review, revision required, overdue, due this week, completed this week), their active projects and minutes logged today. Admin: the same across all active projects. |

### Notifications (Stage 6)

Saved after the change that caused them, then pushed live. The actor never gets a notification about their own action. Kept 180 days.

| Method | Path                      | Auth      | Description                                                                                               |
| ------ | ------------------------- | --------- | --------------------------------------------------------------------------------------------------------- |
| GET    | `/notifications`          | Signed in | Your notifications, newest first. Query: `unread=true`, `since` (ISO time, catch-up), `page`, `pageSize`. |
| POST   | `/notifications/:id/read` | Owner     | Mark one as read (others get 404).                                                                        |
| POST   | `/notifications/read-all` | Signed in | Mark all as read.                                                                                         |
| GET    | `/unread-counts`          | Signed in | `{ notifications, messages, announcements }` for the badges.                                              |

Sent for: task assigned (assignees), submitted for review (Admin), approved / changes requested / reopened (assignees), comment (assignees and Admin), added to a project (the member), announcement published (Team Members), stored files over 20 GB (Admin). Stage 7 adds: progress update posted (Admin); due tomorrow / due today (assignees, once a day); overdue (assignees and Admin, once); new message (one unread notification per person and conversation, refreshed by later messages and marked read when the conversation is read). Chat pack: @mentions in messages and task comments (`MENTIONED`, can be muted); a mentioned person gets the mention instead of the general message or comment notification. Deadline reminders are checked every hour (not in tests).

| Method | Path                         | Auth      | Description                                                                                                                                                   |
| ------ | ---------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/notifications/preferences` | Signed in | `{ muted: NotificationType[] }`: the types you turned off.                                                                                                    |
| PUT    | `/notifications/preferences` | Signed in | `{ muted }`. Storage alerts cannot be turned off; "submitted for review" and "progress update" are Admin-only choices (a member's value for them is ignored). |

### Messages (Stage 6)

A DIRECT conversation is visible only to its two people (not even the Admin can read it). A PROJECT conversation is visible to whoever can see the project. Anyone else gets 404. Conversations of archived projects, and direct conversations with a deactivated person, are read-only.

| Method | Path                          | Auth            | Description                                                                                                                                                                                                                                                                                      |
| ------ | ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/conversations`              | Signed in       | Your direct and project conversations with last message and unread count.                                                                                                                                                                                                                        |
| POST   | `/conversations/direct`       | Signed in       | `{ userId }`. Opens the conversation with that person, creating it once.                                                                                                                                                                                                                         |
| GET    | `/conversations/:id`          | Participant     | One conversation, with `canSend`.                                                                                                                                                                                                                                                                |
| GET    | `/conversations/:id/messages` | Participant     | Top-level messages, oldest first. `limit` (max 100), `before` (message id, older page) or `after` (ISO time, catch-up). `thread=<message id>`: that message's replies instead. Each message has `parentId`, `mentions`, `reactions`, `replyCount` and `lastReplyAt`.                             |
| POST   | `/conversations/:id/messages` | Participant     | `{ body?, attachmentIds?, parentId?, mentionIds? }` (body max 4000; text or a file required). `parentId`: reply in the thread of a top-level, not deleted message of this conversation (threads are one level deep). `mentionIds` (max 20): people who cannot read the conversation are dropped. |
| GET    | `/conversations/:id/members`  | Participant     | Who can be @mentioned: everyone who can read the conversation.                                                                                                                                                                                                                                   |
| POST   | `/conversations/:id/typing`   | Participant     | `{ parentId? }`. Tells the others you are writing (sent at most every 3 s by the app). `204`.                                                                                                                                                                                                    |
| POST   | `/messages/:id/reactions`     | Participant     | `{ emoji }` from 👍 ❤️ 😂 🎉 😮 🙏 ✅ 👀. Adds your reaction, or removes it if you already added it. Returns the message's reactions. Not on deleted messages or read-only conversations.                                                                                                        |
| GET    | `/presence`                   | Signed in       | `{ online: userId[] }`: people with the app open now.                                                                                                                                                                                                                                            |
| POST   | `/conversations/:id/read`     | Participant     | Marks everything up to now as read. `204`.                                                                                                                                                                                                                                                       |
| DELETE | `/messages/:id`               | Sender or Admin | Shows as "Message deleted"; its files are deleted too; recorded in the audit log. `204`.                                                                                                                                                                                                         |

### Meetings (before going live)

A meeting is visible to its organizer, the people invited and the Admin; anyone else gets 404. There is no built-in video: the organizer pastes an `https` link (Google Meet, Zoom, Teams...). A project meeting can only invite active people who can see the project (the Admin and current members). Meetings never appear in a project's activity feed. Times are ISO instants; the app shows them in the person's timezone.

| Method | Path                                      | Auth                       | Description                                                                                                                                                                                     |
| ------ | ----------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/meetings`                               | Signed in                  | `range=upcoming` (default, not ended yet, soonest first) or `past` (newest first), or `from` and `to` (ISO times, up to 62 days, for the calendar). Cancelled meetings are included and marked. |
| GET    | `/meetings/people`                        | Signed in                  | Who can be invited. `projectId` (optional) limits it to that project's people.                                                                                                                  |
| POST   | `/meetings`                               | Signed in                  | `{ title, startsAt, endsAt, agenda?, videoUrl?, projectId?, attendeeIds? }`. You are the organizer. Ends after it starts, at most 12 hours, not in the past. Invited people get a notification. |
| GET    | `/meetings/:id`                           | Organizer, invited, Admin  | Detail with agenda, minutes, action items, `canEdit`, `canTakeMinutes`, `canCreateTasks`.                                                                                                       |
| PATCH  | `/meetings/:id`                           | Organizer or Admin         | Any of the create fields except the project. Moving it or changing the link notifies everyone; newly invited people get an invitation.                                                          |
| POST   | `/meetings/:id/cancel`                    | Organizer or Admin         | Marks it cancelled (kept) and tells everyone. Cancelled meetings are read-only.                                                                                                                 |
| POST   | `/meetings/:id/respond`                   | Invited                    | `{ response: "ACCEPTED" \| "DECLINED" }`.                                                                                                                                                       |
| PUT    | `/meetings/:id/minutes`                   | Organizer, invited, Admin  | `{ minutes }` (plain text, max 50,000). Records who edited last.                                                                                                                                |
| POST   | `/meetings/:id/action-items`              | Organizer, invited, Admin  | `{ text, assigneeId?, dueDate? }`. The assignee must be someone who could be invited.                                                                                                           |
| DELETE | `/meetings/:id/action-items/:itemId`      | Author, organizer or Admin | Not once it became a task.                                                                                                                                                                      |
| POST   | `/meetings/:id/action-items/:itemId/task` | Admin                      | Creates a task from the item (title, due date; assigned to its person if they are a Team Member of the project). `{ projectId }` is required when the meeting has no project. Once per item.    |

Reminders: 15 minutes before the start, the organizer and everyone invited who has not declined get "starts soon" (checked every minute, not in tests; once per meeting, again if it is moved). Notification types: `MEETING_INVITED`, `MEETING_UPDATED`, `MEETING_REMINDER` (all can be muted) and `MEETING_CANCELLED`.

### Project docs (before going live)

Pages belong to a project. Anyone who can see the project (its members and the Admin) can read, create and edit its pages; anyone else gets 404. Pages of an archived project are read-only (400). Bodies are Markdown (max 100,000 characters), shown without raw HTML. Pages nest at most 3 levels.

| Method | Path                               | Auth                | Description                                                                                                                                                                                                                                |
| ------ | ---------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/projects/:projectId/docs`        | Can see the project | The page tree: `id`, `parentId`, `title`, who edited last and when.                                                                                                                                                                        |
| GET    | `/projects/:projectId/docs/people` | Can see the project | Who can be @mentioned (the Admin and active members).                                                                                                                                                                                      |
| POST   | `/projects/:projectId/docs`        | Can see the project | `{ title, body?, parentId?, mentionIds? }`. Saved as version 1. Shows in the project's activity.                                                                                                                                           |
| GET    | `/docs/:id`                        | Can see the project | The page with its breadcrumb `path`, highlighted `mentions`, `version`, `canEdit`, `canDelete`, `canAddChild`.                                                                                                                             |
| PATCH  | `/docs/:id`                        | Can see the project | `{ version, title?, body?, mentionIds? }`. `version` is the one you opened: if someone saved since, `409` and nothing is saved. Each change saves a new version; a save with no change does not. Only newly mentioned people are notified. |
| DELETE | `/docs/:id`                        | Author or Admin     | Only when it has no sub-pages. Hidden, not erased (audited). `204`.                                                                                                                                                                        |
| GET    | `/docs/:id/revisions`              | Can see the project | Every version, newest first: number, title, who, when.                                                                                                                                                                                     |
| GET    | `/docs/:id/revisions/:version`     | Can see the project | One version with its body.                                                                                                                                                                                                                 |
| POST   | `/docs/:id/restore`                | Can see the project | `{ version }`. Saves that version again as the newest one (history is never rewritten).                                                                                                                                                    |

Mentions are kept only for the Admin and active project members, and notify with `MENTIONED` (entity `DOC`).

### Search (before going live)

One search over everything a person can already open; nothing else is found. Each kind follows its own feature's rule: projects and tasks for the Admin and current project members, messages in their direct conversations and in project conversations they can see, pages of projects they can see, meetings they organise or are invited to (the Admin sees all). Deleted messages and pages are never found.

| Method | Path      | Auth      | Description                                                                                                                                                                                                                                                                                                                             |
| ------ | --------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/search` | Signed in | `?q=` (2 to 100 characters; every word must appear, in any order, case ignored) and optional `kind=projects\|tasks\|messages\|docs\|meetings`. Returns `{ query, projects, tasks, messages, docs, meetings }`: 5 of each, or 20 of the one `kind`. Title matches come first, then the newest. A task ref like `WEB-12` finds that task. |

Projects match name, key or description; tasks title or description; messages their text; pages title or text; meetings title, agenda or minutes. Messages and pages carry a `snippet` around the first match.

### Announcements (Stage 6)

| Method | Path                         | Auth      | Description                                                                                         |
| ------ | ---------------------------- | --------- | --------------------------------------------------------------------------------------------------- |
| GET    | `/announcements`             | Signed in | Admin: all, `status` filter, with read counts. Team Member: published and not expired, with `read`. |
| GET    | `/announcements/:id`         | Signed in | Drafts, archived and expired ones are 404 for Team Members.                                         |
| POST   | `/announcements`             | Admin     | `{ title, body, expiresAt? }`. Creates a draft.                                                     |
| PATCH  | `/announcements/:id`         | Admin     | Edit a draft or published announcement (not archived).                                              |
| POST   | `/announcements/:id/publish` | Admin     | Draft → Published. Every active Team Member gets a notification and a read receipt row.             |
| POST   | `/announcements/:id/archive` | Admin     | Published → Archived (stops showing).                                                               |
| DELETE | `/announcements/:id`         | Admin     | Drafts only. `204`.                                                                                 |
| POST   | `/announcements/:id/read`    | Signed in | A Team Member marks it read (also clears its notification).                                         |

### Files (Stage 6)

Allowed: PDF, PNG, JPG, WebP, Word, Excel, PowerPoint, TXT, CSV, ZIP; at most 25 MB. The type is taken from the file extension, never from the browser. Links expire after 5 minutes; there is no public URL.

| Method | Path                        | Auth              | Description                                                                                                                                                                                                                           |
| ------ | --------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/attachments/upload-url`   | Signed in         | `{ ownerType, ownerId?, fileName, sizeBytes }`. TASK / PROJECT: anyone who can see it, while it can change. ANNOUNCEMENT: Admin. MESSAGE / TASK_UPDATE: no `ownerId`; attached when sent. Returns the upload method, URL and headers. |
| POST   | `/attachments/:id/complete` | Uploader          | Confirms the file arrived with the declared size.                                                                                                                                                                                     |
| GET    | `/attachments`              | Can see the owner | `ownerType` (TASK, PROJECT, ANNOUNCEMENT) and `ownerId`.                                                                                                                                                                              |
| GET    | `/attachments/:id/download` | Can see the owner | `{ url, expiresAt }`. 404 for anyone else.                                                                                                                                                                                            |
| DELETE | `/attachments/:id`          | Uploader or Admin | While the owner can change. Kept 30 days, then removed from storage. `204`.                                                                                                                                                           |
| GET    | `/attachments/usage`        | Admin             | Total stored bytes and the 20 GB alert level.                                                                                                                                                                                         |

Progress updates (`POST /tasks/:id/updates`) and messages accept `attachmentIds`: only the sender's own confirmed, unattached files of the matching type.

### Realtime (Stage 6)

Socket.IO at path `/realtime` on the API server, `auth: { token: <access token> }`. Server → browser only: `notification:new`, `message:new`, `message:deleted` (with `parentId` for thread replies), `message:reactions`, `typing`, `presence:update` (`{ userId, online }`, to everyone when someone opens their first tab or closes their last), `conversation:read`, `announcement:published`. After reconnecting, the browser catches up with `GET /notifications?since=` and `GET /conversations/:id/messages?after=`.

### Reports (Stage 7)

Counted from the database. A task is counted once however many people share it; workload rows count it for each person on it and say so. Counts are never turned into a performance score. Every report accepts `format=csv` and then returns a UTF-8 CSV download (`Content-Disposition: attachment`); cells that a spreadsheet would run as a formula (`= + - @`) are prefixed with `'`. Dates are `YYYY-MM-DD` in the organisation's timezone; a period is at most 366 days and defaults to the last 30 days.

| Method | Path                        | Auth      | Description                                                                                                                                                                                                                                  |
| ------ | --------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/reports/overview`         | Admin     | Dashboard statistics: projects by status; tasks by status and open tasks by priority (active projects); overdue; upcoming deadlines (7 days); awaiting review; workload; 12-week trend; project progress; recent activity and announcements. |
| GET    | `/reports/project-progress` | Admin     | Per project: tasks (total, completed, in review, open, overdue), completion %, milestones, members. `includeArchived=true`.                                                                                                                  |
| GET    | `/reports/tasks`            | Admin     | `view` = all, overdue, pending-review, completed; filters `projectId`, `status`, `priority`, `assigneeId`, `dueFrom`, `dueTo`, `completedFrom`, `completedTo`; `page`, `pageSize` (CSV: up to 5,000 rows).                                   |
| GET    | `/reports/workload`         | Admin     | Open work per active Team Member by status, overdue, due in 7 days, plus completed tasks and minutes logged in `from`–`to`.                                                                                                                  |
| GET    | `/reports/trend`            | Admin     | Tasks created and approved per week (Monday start). `weeks` 4–52, default 12.                                                                                                                                                                |
| GET    | `/reports/work-logs`        | Signed in | Time in `from`–`to`: totals by person, project and day. Team Member: own time only. Admin: everyone, or `userId`; `projectId`. The CSV lists every entry.                                                                                    |
| GET    | `/reports/my-activity`      | Signed in | Your history in `from`–`to`: assigned/unassigned, progress updates, submissions, review outcomes, comments, work logs (up to 300). Admin may pass `userId`.                                                                                  |
| GET    | `/reports/my-tasks`         | Signed in | Your tasks: `view` = pending (default) or completed. Admin may pass `userId`.                                                                                                                                                                |

### Settings and audit history (Stage 7)

| Method | Path          | Auth      | Description                                                                                                                                                                                                                                                                                 |
| ------ | ------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/settings`   | Signed in | Organisation name, default timezone, active accounts and the limit (10).                                                                                                                                                                                                                    |
| PATCH  | `/settings`   | Admin     | `{ organizationName?, defaultTimezone? }`. The account limit is fixed and cannot be changed here. Recorded in the audit history.                                                                                                                                                            |
| GET    | `/audit-logs` | Admin     | Newest first, with a readable summary. Filters `category` (auth, user, project, milestone, task, work_log, attachment, message, announcement, settings), `actorId`, `projectId`, `from`, `to`; `page`, `pageSize`; `format=csv` (up to 10,000). Never includes passwords, hashes or tokens. |
