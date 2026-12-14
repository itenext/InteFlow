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

Later endpoints (tasks, reviews, work logs, conversations, announcements, notifications, reports) follow the contracts in the master prompt and are added here when built.
