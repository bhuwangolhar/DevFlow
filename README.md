# DevFlow

[![CI](https://github.com/bhuwangolhar/devflow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/bhuwangolhar/devflow/actions/workflows/ci.yml)

> GitHub-style developer workflow platform: issues and a kanban board, pull-request review with branch protection and status checks, a live activity timeline, signed webhooks, API tokens and AI-assisted summaries, on an event-driven core. In development.

**Live demo (not deployed yet):** <https://devflow.bhuvangolhar.space> · **Demo login:** _added at Step 23_

> Hosted on free tiers: the first request after an idle period can take about a minute while the server wakes. Details in [docs/deploy.md](docs/deploy.md).

## Run locally

Prerequisites: Docker Desktop and Node.js 26 (see `.nvmrc`).

```bash
git clone https://github.com/bhuwangolhar/devflow.git
cd devflow
cp .env.example .env
docker compose up --build
```

Then open <http://localhost:8080> (web) and <http://localhost:3000/api/health> (API). On Windows PowerShell use `Copy-Item .env.example .env` instead of `cp`.

Everyday development uses less memory if only the database runs in Docker:

```bash
docker compose up -d postgres
npm ci
npm run dev -w apps/api
```

Stop the compose `api` container first if you run the API on your machine; both use port 3000.

## Web app

```bash
npm run dev -w apps/api
npm run dev -w apps/web
```

Open <http://localhost:5173>. The dev server proxies `/api` to port 3000. Set `API_PROXY_TARGET` if the API runs elsewhere.

## API docs

Swagger UI is at `/api/docs` and the OpenAPI document at `/api/openapi.json`.

## Database

```bash
docker compose up -d --wait postgres
npm run db:migrate
npm run db:seed
npm test
```

To change the schema, edit a `*.schema.ts` file, run `npm run db:generate`, review the SQL, then migrate. See [database conventions](docs/db-conventions.md) and the [ER diagram](docs/erd.md). Roles are described in [architecture](docs/architecture.md).
