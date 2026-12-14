# InteFlow

**InteFlow by Intenext Solutions** — One Team. Every Project. Complete Workflow.

InteFlow is Intenext Solutions' internal project management and team collaboration platform: projects, tasks with multiple assignees, mandatory Admin approval, work logs, messaging, notifications and reports in one place.

> **Status:** Stage 2 (Sign-in and team accounts) of 8. See [docs/development-progress.md](docs/development-progress.md).

## What's inside

| Folder            | What it is                                                                       |
| ----------------- | -------------------------------------------------------------------------------- |
| `apps/frontend`   | Next.js web app (React, TypeScript, Tailwind CSS, Lucide icons) on port **3000** |
| `apps/backend`    | NestJS REST API under `/api/v1` with Prisma + PostgreSQL, on port **4000**       |
| `packages/shared` | Enums, labels and API types used by both apps                                    |
| `infra`           | `docker-compose.yml` for local PostgreSQL                                        |
| `docs`            | Architecture, database, API, progress and deployment docs                        |

## Run InteFlow on your computer (localhost)

### 1. Install these once

| Tool           | Version                          | Download                                         |
| -------------- | -------------------------------- | ------------------------------------------------ |
| Node.js        | 24 LTS (22.12 or newer works)    | <https://nodejs.org>                             |
| npm            | 11 or newer (comes with Node 24) | run `npm install -g npm@11` if `npm -v` shows 10 |
| Git            | any recent                       | <https://git-scm.com>                            |
| Docker Desktop | any recent                       | <https://www.docker.com/products/docker-desktop> |

Docker runs PostgreSQL for you. If you prefer, you can install PostgreSQL 16 or newer yourself instead (see [Troubleshooting](#troubleshooting)).

Check everything is installed (open a terminal: **Terminal** on Mac, **PowerShell** on Windows):

```bash
node -v      # v24.x.x (or v22.12+)
npm -v       # 11.x.x
git --version
docker --version
```

### 2. Get the code

```bash
git clone https://github.com/itenext/InteFlow.git
cd InteFlow
```

### 3. Create your `.env` file

The `.env` file holds settings and passwords. It stays on your computer and is never committed.

```bash
# Mac / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

The default values work for local development as they are. For any shared or production server, replace `JWT_ACCESS_SECRET` with a long random value (the command to generate one is in the file).

### 4. Install dependencies

```bash
npm install
```

This takes a minute or two the first time. Warnings about funding or install scripts are fine. If npm asks about install scripts, only `prisma` and `@prisma/engines` need them, and they are already approved in `package.json`.

### 5. Start the database

Make sure Docker Desktop is open and running, then:

```bash
npm run db:up
```

Expected output ends with something like:

```
 ✔ Container inteflow-postgres-1  Healthy
```

### 6. Create the database tables

```bash
npm run db:migrate
```

Expected output includes:

```
Your database is now in sync with your schema.
```

### 7. Create the Admin account (once)

```bash
npm run admin:create -- --email you@yourcompany.com --name "Your Name"
```

Expected output:

```
Admin account created.
  Email:              you@yourcompany.com
  Temporary password: Ab3d-Ef4g-Hj5k
```

Keep this temporary password for the next steps. It is shown only once. InteFlow has exactly one Admin; running the command again is refused.

### 8. Start InteFlow

```bash
npm run dev
```

This starts the backend (`[api]`, blue) and the frontend (`[web]`, magenta) together. Wait until you see both:

```
[api] ... InteFlow API running at http://localhost:4000/api/v1
[web] ✓ Ready in ...
```

### 8. Open it

| URL                                   | What you should see                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| <http://localhost:3000>               | The InteFlow dashboard with **System status: API OK, Database OK**                   |
| <http://localhost:3000/login>         | The sign-in page layout (sign-in itself arrives in Stage 2)                          |
| <http://localhost:4000/api/v1/health> | JSON: `{"success":true,"data":{"status":"ok", ... "database":{"status":"up", ...}}}` |
| <http://localhost:4000/api/docs>      | Swagger API documentation                                                            |

Stop with **Ctrl + C**. Stop the database with `npm run db:down` (your data is kept).

## Everyday commands

Run these from the repository root.

| Command                                        | What it does                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`                                  | Start backend + frontend in watch mode                                          |
| `npm run dev:backend` / `npm run dev:frontend` | Start only one app                                                              |
| `npm run db:up` / `npm run db:down`            | Start / stop local PostgreSQL                                                   |
| `npm run db:migrate`                           | Apply database migrations (and create a new one after changing `schema.prisma`) |
| `npm run db:studio`                            | Open Prisma Studio to browse the database                                       |
| `npm run build`                                | Production build of everything                                                  |
| `npm run lint`                                 | Lint all workspaces                                                             |
| `npm run typecheck`                            | Type-check all workspaces                                                       |
| `npm test`                                     | Unit tests                                                                      |
| `npm run test:e2e`                             | Backend end-to-end tests (needs the database running)                           |

## Troubleshooting

**`Cannot connect to the Docker daemon` / `docker: command not found`**
Open Docker Desktop and wait until it says it is running, then run `npm run db:up` again.

**`port is already allocated` or `address already in use` on 5432**
Another PostgreSQL is already running. Either stop it, or change `POSTGRES_PORT` in `.env` (for example to `5433`) and change the port inside `DATABASE_URL` to match.

**`EADDRINUSE: address already in use :::4000` or `:3000`**
Something else uses that port. Close the other program, or change `API_PORT` (and `API_INTERNAL_URL`) in `.env`.

**Dashboard shows "API: Unreachable"**
The backend is not running or crashed. Look at the `[api]` lines in the terminal for the error.

**Dashboard shows "Database: Down"**
PostgreSQL is not running. Run `npm run db:up`, then click **Check now**.

**`Invalid environment configuration: DATABASE_URL ...`**
You have no `.env` file, or it is missing `DATABASE_URL`. Repeat step 3.

**`npm error Cannot read properties of null (reading 'edgesOut')`**
Your npm is version 10. Run `npm install -g npm@11` and try again.

**Forgot the Admin password**
On the machine that runs InteFlow, run `npm run admin:reset-password`. It prints a new temporary password and signs the Admin out everywhere.

**A Team Member forgot their password**
As Admin, open **Team**, click **Reset password** on their row and share the new temporary password with them.

**`Too many requests` when signing in**
After 10 failed attempts for the same email, sign-in pauses for 15 minutes.

**Using your own PostgreSQL instead of Docker**
Create a user and database, then put their details in `DATABASE_URL` in `.env`, for example:

```sql
CREATE ROLE inteflow LOGIN PASSWORD 'inteflow_dev_password' CREATEDB;
CREATE DATABASE inteflow OWNER inteflow;
```

## Documentation

- [Architecture](docs/architecture.md)
- [Database](docs/database.md)
- [API](docs/api.md)
- [Development progress](docs/development-progress.md)
- [Deployment](docs/deployment.md)

## License

Private and proprietary. © Intenext Solutions.
