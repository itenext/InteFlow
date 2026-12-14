# Working on InteFlow

Read `README.md` and `docs/architecture.md` first. The approved scope and stage plan come from the master development prompt; do not add out-of-scope features.

- Monorepo with npm 11 workspaces. Run commands from the repository root (`npm run dev`, `npm test`, `npm run test:e2e`, `npm run lint`, `npm run typecheck`, `npm run build`).
- One `.env` at the root (copy `.env.example`). Never commit secrets.
- Backend (`apps/backend`): NestJS 12, **ESM only**: relative imports end in `.js`, use `import.meta.dirname`, tests run on Vitest (`vi.fn()`). Nest docs index: https://docs.nestjs.com/llms.txt.
- Frontend (`apps/frontend`): Next.js 16.5; see `apps/frontend/AGENTS.md` and the docs in `node_modules/next/dist/docs/`.
- Database: every schema change is a Prisma migration committed with the code (`docs/database.md`). Never run destructive commands against production.
- Business rules live in the backend, in one place each. Never trust a user id from the client. Only an Admin review can complete a task.
- No fake data, no buttons without behaviour. Unbuilt screens stay disabled.
- Update `docs/development-progress.md` (and `docs/api.md` / `docs/database.md` when they change) at the end of each stage.
