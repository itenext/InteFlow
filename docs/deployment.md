# Deployment

Production hosting, domain, email, file storage, backups and monitoring are open decisions, scheduled for Stage 8 (storage in Stage 6). No paid provider is chosen without the owner's approval.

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
- Daily database backups with a tested restore (procedure to be written in Stage 8).
