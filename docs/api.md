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

| Method | Path                             | Auth            | Description                                                                                                                                                                                                                                                        |
| ------ | -------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/tasks`                         | Signed in       | List. Query: `search` (title or ref such as `WEB-12`), `projectId`, `milestoneId`, `status`, `scope` (`open` = not Completed), `priority`, `assigneeId` (a user id or `me`), `overdue=true`, `sort` (`updated`, `due`, `priority`, `created`), `page`, `pageSize`. |
| POST   | `/tasks`                         | Admin           | `{ projectId, title, description?, priority?, startDate?, dueDate?, estimateHours?, milestoneId?, assigneeIds? }`. Assignees must be active Team Members of the project. The ref is `<project key>-<number>`.                                                      |
| GET    | `/tasks/:id`                     | Project member  | Task detail with assignees (each with their latest progress) and `allowedActions`.                                                                                                                                                                                 |
| PATCH  | `/tasks/:id`                     | Admin           | Edit details (not status). Not allowed once Completed.                                                                                                                                                                                                             |
| PUT    | `/tasks/:id/assignees`           | Admin           | `{ userIds }`: the full assignee list. Changes are kept in the assignment history.                                                                                                                                                                                 |
| POST   | `/tasks/:id/start`               | Assignee        | To Do → In Progress.                                                                                                                                                                                                                                               |
| POST   | `/tasks/:id/submit-review`       | Assignee        | `{ summary }`. In Progress or Revision Required → In Review.                                                                                                                                                                                                       |
| POST   | `/tasks/:id/review`              | Admin           | `{ decision: "APPROVE" \| "REQUEST_CHANGES", feedback }`. In Review → Completed, or → Revision Required (feedback required). The task row is locked, so two reviews at once cannot both apply.                                                                     |
| POST   | `/tasks/:id/reopen`              | Admin           | `{ reason }`. Completed → Revision Required.                                                                                                                                                                                                                       |
| POST   | `/tasks/:id/hold`                | Admin           | `{ reason? }`. Any open status → On Hold.                                                                                                                                                                                                                          |
| POST   | `/tasks/:id/resume`              | Admin           | On Hold → the status it had before.                                                                                                                                                                                                                                |
| GET    | `/tasks/:id/reviews`             | Project member  | Submissions, approvals, change requests and reopenings (append-only).                                                                                                                                                                                              |
| GET    | `/tasks/:id/assignment-history`  | Project member  | Who was assigned or unassigned, by whom and when.                                                                                                                                                                                                                  |
| GET    | `/tasks/:id/updates`             | Project member  | Progress updates, newest first.                                                                                                                                                                                                                                    |
| POST   | `/tasks/:id/updates`             | Assignee        | `{ summary, progressPct, blocker? }`. Task progress = average of each assignee's latest report.                                                                                                                                                                    |
| GET    | `/tasks/:id/comments`            | Project member  | Comments, oldest first (deleted ones show as deleted).                                                                                                                                                                                                             |
| POST   | `/tasks/:id/comments`            | Project member  | `{ body }`.                                                                                                                                                                                                                                                        |
| PATCH  | `/tasks/:id/comments/:commentId` | Author          | Edit your own comment.                                                                                                                                                                                                                                             |
| DELETE | `/tasks/:id/comments/:commentId` | Author or Admin | Soft delete (recorded in the audit log).                                                                                                                                                                                                                           |

Related rules: a project member who still has open tasks in a project cannot be removed from it, and a milestone with tasks cannot be deleted. Tasks of archived projects are read-only.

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

Later endpoints (conversations, announcements, notifications, reports) follow the contracts in the master prompt and are added here when built.
