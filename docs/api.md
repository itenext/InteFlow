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

## Endpoints

| Method | Path      | Auth   | Stage | Description                                                                                                          |
| ------ | --------- | ------ | ----- | -------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health` | Public | 1     | API version, environment, uptime and database status. `status` is `ok` when PostgreSQL answers, `degraded` when not. |

Planned endpoints follow the contracts in the master prompt (auth, users, projects, tasks, reviews, work logs, conversations, announcements, notifications, reports). Each is added here when built, with any change to the original contract noted.
