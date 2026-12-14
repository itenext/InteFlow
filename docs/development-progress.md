# Development progress

| Stage | Name                                           | Status          |
| ----- | ---------------------------------------------- | --------------- |
| 1     | Foundation                                     | Done, in review |
| 2     | Authentication and user management             | Not started     |
| 3     | Project management                             | Not started     |
| 4     | Task management and approval workflow          | Not started     |
| 5     | Team Member workspace                          | Not started     |
| 6     | Collaboration (messages, notifications, files) | Not started     |
| 7     | Reports and analytics                          | Not started     |
| 8     | Testing and deployment                         | Not started     |

## Stage 1 — Foundation (2026-12-14)

### Built

- npm workspaces monorepo: `apps/frontend`, `apps/backend`, `packages/shared`.
- Backend: NestJS 12, `/api/v1` prefix, environment validation (Zod), Prisma 7 + PostgreSQL, `GET /api/v1/health`, Swagger at `/api/docs`, Helmet headers, CORS allowlist, strict DTO validation, standard success and error response format.
- First migration: `organization_settings` (10-account limit, default timezone) with single-row and positive-limit CHECK constraints.
- Frontend: Next.js 16.5, Tailwind 4 brand tokens (navy, royal blue, neutral greys), Inter font, responsive app shell (desktop sidebar, mobile drawer), role-based navigation config, live System status card, sign-in page layout.
- Shared package: Role, ProjectStatus, Priority, TaskStatus, MilestoneStatus enums, UI labels, `isTaskOverdue`, API response types.
- Local PostgreSQL via Docker Compose; README with step-by-step local setup.
- GitHub Actions CI: lint, type-check, build, unit tests, e2e tests against PostgreSQL 17.

### Verified

- `npm run build`, `npm run lint`, `npm run typecheck` pass.
- Unit tests pass (backend: env validation, error filter; shared: overdue rule).
- E2E tests pass against a real PostgreSQL: health reports database up, settings row exists with limit 10, unknown routes return the standard error format, security headers are present.
- Manually: dashboard at `http://localhost:3000` shows API OK and Database OK; works at desktop and 390 px mobile width.

### Decisions made during Stage 1

- **npm 11 required.** npm 10 crashes resolving this dependency tree (`edgesOut` bug). Node 24 ships npm 11.
- **Root `.env` only.** Both apps read the single `.env` at the repository root.
- **API through the frontend origin.** The browser calls `/api/v1/*` on port 3000 and Next.js forwards it, so Stage 2's refresh-token cookie stays first-party.
- **No local object storage yet.** MinIO's free Docker image is no longer maintained, so the local S3-compatible service will be chosen together with the production storage provider in Stage 6.
- **NestJS Observe removed.** The Nest 12 starter adds a hosted telemetry service; it was removed because monitoring providers are an open decision (Stage 8).
- **TypeScript 6** (not 7) because NestJS 12's CLI and Swagger plugin support TypeScript up to 6.

### Known issues

- `npm audit` reports advisories in development-only tooling (`effect` via the Prisma CLI config loader, `minimatch` via the Nest CLI). They do not ship in the running app. Re-check when Prisma and the Nest CLI release fixes.
