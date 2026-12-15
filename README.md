# InteFlow

**InteFlow by Intenext Solutions** — One Team. Every Project. Complete Workflow.

InteFlow is Intenext Solutions' internal project management and team collaboration platform: projects, tasks with multiple assignees, mandatory Admin approval, work logs, messaging, notifications and reports in one place.

> **Status:** Stage 8 (testing and local deployment) of 8. See [docs/development-progress.md](docs/development-progress.md).

## What's inside

| Folder            | What it is                                                                       |
| ----------------- | -------------------------------------------------------------------------------- |
| `apps/frontend`   | Next.js web app (React, TypeScript, Tailwind CSS, Lucide icons) on port **3000** |
| `apps/backend`    | NestJS REST API under `/api/v1` with Prisma + PostgreSQL, on port **4000**       |
| `packages/shared` | Enums, labels and API types used by both apps                                    |
| `infra`           | Optional `docker-compose.yml` for PostgreSQL                                     |
| `docs`            | Architecture, database, API, progress and deployment docs                        |

## Run InteFlow on your computer (localhost)

**Full step-by-step guide, Windows first: [docs/local-setup.md](docs/local-setup.md).** No Docker needed.

In short, with Node.js 24 LTS, npm 11, Git and PostgreSQL 16+ installed:

```bash
git clone https://github.com/itenext/InteFlow.git
cd InteFlow
npm install
npm run setup     # creates .env, the database, its tables and the Admin account
npm run local     # builds and starts InteFlow at http://localhost:3000
```

`npm run setup` asks for the PostgreSQL superuser password once (to create the `inteflow` database user and database), then for the Admin's email and name. It prints the Admin's temporary password once. It is safe to run again.

Prefer Docker for the database? `npm run db:up` starts PostgreSQL from `infra/docker-compose.yml` with the default `.env` values; then run `npm run setup`.

## Everyday commands

Run these from the repository root.

| Command                                        | What it does                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| `npm run setup`                                | First-time setup (safe to repeat): .env, database, tables, Admin     |
| `npm run local`                                | Everyday use: update tables, build, start (http://localhost:3000)    |
| `npm start`                                    | Start the last build without rebuilding                              |
| `npm run dev`                                  | Start backend + frontend in watch mode (for code changes)            |
| `npm run dev:backend` / `npm run dev:frontend` | Start only one app                                                   |
| `npm run db:backup`                            | Save the database and uploaded files to `backups/`                   |
| `npm run db:restore -- <file>.dump`            | Replace all data with a backup (asks to confirm)                     |
| `npm run db:deploy`                            | Apply pending database migrations                                    |
| `npm run db:migrate`                           | Create a migration after changing `schema.prisma` (development only) |
| `npm run db:up` / `npm run db:down`            | Start / stop PostgreSQL in Docker (optional)                         |
| `npm run db:studio`                            | Open Prisma Studio to browse the database                            |
| `npm run admin:reset-password`                 | Print a new temporary Admin password                                 |
| `npm run build`                                | Production build of everything                                       |
| `npm run lint` / `npm run typecheck`           | Lint / type-check all workspaces                                     |
| `npm test` / `npm run test:e2e`                | Unit tests / backend end-to-end tests (needs the database)           |

## Troubleshooting

See [Troubleshooting in docs/local-setup.md](docs/local-setup.md#troubleshooting).

## Documentation

- [Local setup (Windows, macOS, Linux)](docs/local-setup.md)
- [Architecture](docs/architecture.md)
- [Database](docs/database.md)
- [API](docs/api.md)
- [Development progress](docs/development-progress.md)
- [Deployment](docs/deployment.md)

## License

Private and proprietary. © Intenext Solutions.
