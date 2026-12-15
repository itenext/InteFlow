# InteFlow architecture

The approved plan is in the project's planning document ("InteFlow architecture and Stage 1 plan"). This file records what is built and the rules the code follows.

## Overview

```
Browser ──HTTPS──▶ Next.js frontend (port 3000)
                     │  /api/v1/* is forwarded (Next.js rewrite)
                     ▼
                   NestJS backend (port 4000, prefix /api/v1)
                     │  Prisma (driver adapter: @prisma/adapter-pg)
                     ▼
                   PostgreSQL
```

- The frontend only displays data and calls the API. It never talks to the database and never decides business rules.
- The browser always calls `/api/v1/...` on the frontend's own origin. Next.js forwards it to the backend (`API_INTERNAL_URL`). This keeps auth cookies first-party (Stage 2) and avoids CORS in normal use.
- Realtime (Socket.IO, Stage 6) connects to the backend directly (`NEXT_PUBLIC_REALTIME_URL`, path `/realtime`), authenticated with the access token. The server only pushes events, and only after the data is saved; every change still goes through the REST API. Each socket joins its own `user:<id>` room, and the server decides who receives each event, so a person removed from a project stops receiving its messages at once. A connection is closed when its access token expires, and the browser reconnects with a fresh one and reloads what it missed.
- File storage (Stage 6) is private and S3-compatible (`apps/backend/src/storage`). The browser asks the API for a 5-minute upload link, sends the file straight to storage, then confirms it; downloads check access to the file's task, project, message or announcement every time and return a 5-minute link. In development the `local` driver keeps files in `.storage/` and serves its own signed links; production will use the `s3` driver with a bucket chosen together with hosting (Stage 8).

## Stack (versions pinned in package.json)

| Part       | Technology                                                                                |
| ---------- | ----------------------------------------------------------------------------------------- |
| Runtime    | Node.js 24 LTS (22.12+ supported), npm 11 workspaces                                      |
| Frontend   | Next.js 16.5 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4, Lucide |
| Backend    | NestJS 12 (ESM), TypeScript 6, Express adapter, Swagger, Helmet, Vitest                   |
| Database   | PostgreSQL 17 (16+ supported), Prisma ORM 7.10 with `prisma-client` generator             |
| Validation | `class-validator` DTOs via the global `ValidationPipe`; Zod for environment variables     |

## Backend request pipeline

Every request passes the same steps, configured once in `apps/backend/src/app.setup.ts`:

1. Helmet security headers, CORS restricted to `CORS_ORIGINS`.
2. Global prefix `/api/v1`.
3. Global guards in order: `AppThrottlerGuard` (rate limits) → `JwtAuthGuard` (valid access token, active account, password not changed since the token was issued, temporary password restriction) → `RolesGuard` (`@Roles('ADMIN')`). Routes opt out of authentication only with `@Public()`. Resource-level access policies (project membership, task assignment) arrive in Stages 3 and 4.
4. `ValidationPipe` with `whitelist` + `forbidNonWhitelisted`: unknown fields are rejected.
5. Controller → service (business rules, transactions, audit log).
6. `ResponseEnvelopeInterceptor` wraps success as `{ success: true, data, meta? }`.
7. `AllExceptionsFilter` turns any error into `{ success: false, error: { statusCode, code, message, details? }, path, timestamp }`. Unexpected errors are logged on the server and shown to clients only as a generic message.

The e2e tests call the same `configureApp()` so they test the real configuration.

## Rules the code follows

- **Backend is authoritative.** Hidden buttons are only convenience; every permission is checked in the API.
- **Actor comes from the session**, never from a user id in the request body.
- **One place per business rule.** Task status transitions will live only in `apps/backend/src/tasks/task-state-machine.ts` (Stage 4). Shared enums live in `packages/shared`.
- **Only an Admin review can complete a task.** Enforced by the review endpoint, the state machine and a database CHECK constraint (Stage 4).
- **Account limit and single Admin** are enforced in a locking transaction and by a partial unique index.
- **Sessions:** 15-minute access token in browser memory; rotating refresh token in an httpOnly SameSite=Strict cookie on the frontend's origin. The Next.js `proxy.ts` sends visitors without the cookie to `/login`; `AuthGate` restores the session in the browser and enforces the temporary-password step. The API remains the real check.
- **Project visibility** is decided only in `apps/backend/src/projects/project-access.service.ts`: the Admin sees every project, a Team Member only projects they currently belong to, and anyone else gets 404 (not 403), so private projects stay invisible. Later modules (tasks, files, messages) reuse it.
- **Calendar dates** (due dates, start and target dates) are stored as `date` and sent as `YYYY-MM-DD`, with no timezone shift.
- **Audit:** `AuditService.record()` is called inside the same transaction as the change it records.
- **No fake data.** Dashboard numbers come from database queries; screens that are not built yet are shown as disabled "Soon" items.
- **UTC in the database**, rendered in the user's timezone (default `Asia/Kolkata`).
- **Organisation days:** "today", overdue checks, reminders and report periods use the organisation's default timezone (`OrgClockService`; `startOfDay()` converts a day to the instant it begins there).
- **Reports** live in `apps/backend/src/reports/`: one service that counts each task once (per-person rows say they count shared tasks for each person), and CSV through `reports/csv.ts`, which escapes cells and neutralises spreadsheet formulas. The response envelope passes file downloads (`StreamableFile`) through unchanged.
- **Notification preferences** are applied in one place: `NotificationsService` skips people who turned a type off.

## Folder layout

See the README's "What's inside" table. Each backend feature module follows the same pattern:

```
src/<feature>/
  <feature>.module.ts
  <feature>.controller.ts
  <feature>.service.ts
  dto/
  <feature>.service.spec.ts
```

Frontend:

```
src/proxy.ts         redirects visitors without a session cookie to /login
src/app/(auth)/      sign-in and the forced change-password page
src/contexts/        AuthProvider (session, login, logout, token renewal)
src/app/(app)/       signed-in pages inside the AppShell (dashboard, team, projects, profile)
src/components/ui/        generic building blocks (Card, StatusBadge)
src/components/layout/    AppShell, sidebar, brand
src/components/features/  feature components (team/, projects/, profile/)
src/config/          navigation per role
src/hooks/           React hooks (useHealth)
src/services/        API client + one file per API module
src/lib/             small helpers
```

## Look and theme

- Design tokens live in `apps/frontend/src/app/globals.css`. Components use semantic colours (`bg-surface`, `bg-panel`, `bg-sidebar`, `bg-muted`, `bg-hover`, `border-border`, `text-fg`, `text-fg-muted`, `text-fg-subtle`, `bg-primary`) rather than raw greys, so light and dark themes swap in one place.
- Dark theme: the `dark` class on `<html>`, set before paint by a small inline script (`lib/theme.ts`) from the browser's saved choice or the system setting. The toggle is in the top bar (`components/layout/theme-toggle.tsx`). Tinted status colours (badges, alerts) are re-stepped for dark in the same file.
- Chart colours are CSS variables (`--series-1` … `--series-5`, grid, axis, ink) with validated light and dark steps.
