# Deployment

Production hosting, domain, email, file storage and monitoring are open decisions, on hold while InteFlow runs on one PC. No paid provider is chosen without the owner's approval.

**Running on your own PC:** see [local-setup.md](local-setup.md) (`npm run setup`, then `npm run local`).

## What the apps need in any environment

| Variable           | Used by                      | Example                                                     |
| ------------------ | ---------------------------- | ----------------------------------------------------------- |
| `NODE_ENV`         | backend                      | `production`                                                |
| `API_PORT`         | backend                      | `4000`                                                      |
| `CORS_ORIGINS`     | backend                      | `https://inteflow.example.com`                              |
| `DATABASE_URL`     | backend                      | `postgresql://user:pass@host:5432/inteflow?sslmode=require` |
| `API_INTERNAL_URL` | frontend (build and runtime) | `http://backend:4000`                                       |

## Build and run (any Node.js host)

```bash
npm ci
npm run build
npm run prisma:deploy -w @inteflow/backend   # apply migrations
npm run start:prod -w @inteflow/backend      # API on API_PORT
npm run start -w @inteflow/frontend          # web on port 3000
```

Requirements already known:

- The backend must be a long-running Node.js process (Socket.IO in Stage 6), not serverless functions.
- HTTPS in front of both apps; Swagger is disabled when `NODE_ENV=production`.
- Daily database backups with a tested restore (below).
- Browser security headers come from `apps/frontend/next.config.ts`. HSTS and `upgrade-insecure-requests` are sent only when every origin in `CORS_ORIGINS` is `https://`. Set `CSP_CONNECT_SRC` to the storage bucket's origin when `STORAGE_DRIVER=s3`, so browser uploads are allowed.
- The reverse proxy must send `/realtime` (WebSocket) to the backend; Next.js forwards only `/api/v1`.

## Backups and restore

`npm run db:backup` writes `backups/inteflow_<date>_<time>.dump` (pg_dump custom format) and, with `STORAGE_DRIVER=local`, a copy of the uploaded files as `<same name>_files`. Set `BACKUP_DIR` to write elsewhere and `PG_BIN` if the PostgreSQL tools are not on `PATH`. The `pg_dump` version must be the same as or newer than the server's.

`npm run db:restore -- <file>.dump` replaces all data in the database named in `DATABASE_URL` (and the files folder, keeping the old one as `.storage.before-restore-<time>`). It asks for the database name, restores in one transaction, and refuses to run with `NODE_ENV=production`. A production restore is a manual, approved step: restore into a new database first, check it, then switch `DATABASE_URL`.

Test a restore at least once a month into a scratch database, and keep copies off the machine.
