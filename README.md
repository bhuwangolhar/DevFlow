# DevFlow

[![CI](https://github.com/bhuwangolhar/devflow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/bhuwangolhar/devflow/actions/workflows/ci.yml)

> A GitHub-style developer workflow platform: issues, a kanban board and pull request review, with a live activity timeline, built on an event-driven core in TypeScript and Postgres.

**Live demo:** <https://devflow.bhuvangolhar.space> · **Demo login:** click **Continue as demo user** (no sign-up).

> Hosted on free tiers: the first request after an idle period can take about a minute while the server wakes. See [docs/deploy.md](docs/deploy.md).

## Screenshots

![Kanban board](docs/screenshots/board.png)
![Pull request with an inline comment](docs/screenshots/review.png)
![Activity timeline](docs/screenshots/activity.png)

## What this project demonstrates

- A transactional outbox: every issue and pull request change writes its event in the same transaction, then `pg_notify` wakes live clients only if it commits.
- A Postgres job queue using `FOR UPDATE SKIP LOCKED`, with retries, backoff, stale-lock recovery and graceful shutdown.
- Real-time updates over Socket.IO with replay after reconnect, without Redis.
- Race-safe workflows: shared issue and pull request numbering, fractional board ordering and a merge that refuses code the caller has not seen.
- Hand-written GitHub OAuth with rotating refresh tokens and reuse detection.

## Features

- Projects with four roles; non-members get 404.
- Issues with labels, assignees, priority, Markdown, comments, `@mentions`, `#123` links, full-text search and keyset pagination.
- Kanban board with drag and drop, custom columns and state rules.
- Pull requests from a pasted unified diff, a diff viewer, reviews, line comment threads, merge and close.
- `fixes #n`, `closes #n` and `resolves #n` close issues when a pull request merges.
- Scoped, hashed personal API tokens, and a checks API for external CI.
- Branch protection: required approvals and checks, dismissal of stale approvals, and merge gating with reasons.

Planned next: signed webhooks, and AI summaries with duplicate detection. DevFlow does not host git repositories.

## Report a check from CI

Create a token with the `checks:write` scope under **API tokens**. Add `pulls:read` to look up the head SHA.

```bash
API=https://api.devflow.bhuvangolhar.space/api/v1/projects/PROJECT_ID/pulls/PR_NUMBER
SHA=$(curl -s "$API" -H "Authorization: Bearer $DEVFLOW_TOKEN" | jq -r .headSha)
curl -X POST "$API/checks" \
  -H "Authorization: Bearer $DEVFLOW_TOKEN" -H "Content-Type: application/json" \
  -d "{\"headSha\":\"$SHA\",\"name\":\"tests\",\"status\":\"completed\",\"conclusion\":\"success\"}"
```

In GitHub Actions, store the token as the secret `DEVFLOW_TOKEN` and add a step after your tests:

```yaml
- name: Report to DevFlow
  if: always()
  env:
    DEVFLOW_TOKEN: ${{ secrets.DEVFLOW_TOKEN }}
    API: https://api.devflow.bhuvangolhar.space/api/v1/projects/PROJECT_ID/pulls/PR_NUMBER
    RESULT: ${{ job.status == 'success' && 'success' || 'failure' }}
  run: |
    SHA=$(curl -sf "$API" -H "Authorization: Bearer $DEVFLOW_TOKEN" | jq -r .headSha)
    curl -sf -X POST "$API/checks" \
      -H "Authorization: Bearer $DEVFLOW_TOKEN" -H "Content-Type: application/json" \
      -d "{\"headSha\":\"$SHA\",\"name\":\"tests\",\"status\":\"completed\",\"conclusion\":\"$RESULT\"}"
```

## Architecture

```mermaid
flowchart LR
  B[Browser: React] -->|REST /api| A[Express API]
  B <-->|Socket.IO| A
  A -->|one transaction: change, event, job| P[(PostgreSQL 18)]
  P -->|NOTIFY on commit| A
  W[Worker loop] -->|claim with SKIP LOCKED| P
```

The API is a modular monolith: `routes → controller → service → repository`, and modules import each other only through `index.ts`. Locally the worker is its own container; on the free host it runs inside the API process.

## Tech stack

TypeScript, Node.js 26, Express 5, Zod 4, Drizzle ORM with raw SQL, PostgreSQL 18, Socket.IO, React, Vite, TanStack Query, Tailwind CSS, Vitest, Docker, GitHub Actions. Hosting: Vercel, Render and Neon.

## Key decisions

Described in [docs/architecture.md](docs/architecture.md): events and ordering, the job queue, real-time delivery, board ranking, review rules. Database rules are in [docs/db-conventions.md](docs/db-conventions.md), and the schema in [docs/erd.md](docs/erd.md).

## Run locally

Prerequisites: Docker Desktop and Node.js 26 (see `.nvmrc`).

```bash
git clone https://github.com/bhuwangolhar/devflow.git
cd devflow
cp .env.example .env
docker compose up --build -d --wait
docker compose exec api node dist/seed.js
```

Open <http://localhost:8080>. On Windows PowerShell use `Copy-Item .env.example .env` instead of `cp`.

For development with reload:

```bash
docker compose up -d --wait postgres
npm ci
npm run db:migrate
npm run db:seed
npm run dev -w apps/api
npm run dev -w apps/web   # in a second terminal, then open http://localhost:5173
```

GitHub sign-in locally needs a GitHub OAuth App with callback `http://localhost:5173/api/v1/auth/github/callback`, with its keys in `.env`. The demo login works without one.

## Tests

```bash
docker compose up -d --wait postgres
npm test
```

API tests run against a real PostgreSQL database. CI runs lint, type checks, tests, builds and Docker images on every pull request.

## API docs

Swagger UI is at `/api/docs`, and the OpenAPI document at `/api/openapi.json`.

## Measured results

Not measured yet. Only numbers from real runs will be listed here.

## Known limitations

- Pull requests are records with a pasted diff. Merging changes no code.
- Comment edits and settings changes do not appear on the timeline or update live.
- On the free host, background jobs pause while the service sleeps.
- Rate limits are held in memory, so they reset on restart.

## Webhooks

Maintainers add them under a project's Settings. Each request is a JSON `POST` with these headers:

| Header                    | Meaning                                                   |
| ------------------------- | --------------------------------------------------------- |
| `X-DevFlow-Event`         | Event type, such as `pr.merged`                           |
| `X-DevFlow-Delivery`      | Delivery id; use it to ignore a repeat                    |
| `X-DevFlow-Timestamp`     | Unix seconds when sent                                    |
| `X-DevFlow-Signature-256` | `sha256=` and the hex HMAC-SHA256 of `<timestamp>.<body>` |

A 2xx answer within 5 seconds counts as delivered. Anything else is retried after about 10 s, 1 min, 5 min, 30 min, 2 h, 6 h and 12 h (each varied by up to 20%), then marked dead. Any finished delivery can be sent again from the log.

Targets must be public addresses, over https in production. Private, loopback and link-local addresses are refused after DNS resolution, the connection goes to the checked address, and redirects are not followed. For local development set `ALLOW_PRIVATE_WEBHOOK_TARGETS=true`.

Delivery is at least once. [`scripts/webhook-receiver.mjs`](scripts/webhook-receiver.mjs) shows how to verify a request.

## AI features

The app works with no API key: `AI_PROVIDER=mock` gives fixed-form answers offline. For real answers set `AI_PROVIDER=gemini` and `GEMINI_API_KEY`, then try `npm run ai:check`.

- Model output must match a schema, or the run is retried once and then marked failed.
- Recognisable secrets are redacted before anything is sent. This is pattern matching, not a guarantee.
- Lockfiles, generated and binary files are left out, and large diffs are cut to a token budget.
- Each project has a daily limit, and every call is recorded in `ai_runs`.
- Opening a pull request or pushing to it queues a summary. It is cached per head, and a failure never blocks the pull request.
- Google's terms for unpaid use allow it to use submitted content, so do not send private code on a free key.

## Duplicate issue detection

Each issue's title and description is turned into a vector and stored with pgvector. The new-issue form and the issue page list the closest issues of the same project above a similarity threshold.

Measured with the offline **mock** embeddings on 30 hand-written pairs: precision 79%, recall 73% at threshold 0.25 ([details](docs/ai-eval.md)). The threshold was tuned on the same pairs, so treat these as optimistic. The mock matches shared words, not meaning. Gemini embeddings have not been measured: run `npm run ai:eval` with `AI_PROVIDER=gemini`.

After changing the embedding model, queue every issue again:

```sql
INSERT INTO jobs (type, payload, max_attempts)
SELECT 'issue.embed', jsonb_build_object('issueId', id), 5 FROM issues;
```

## Security

Every API route has an access rule that the tests enforce, along with checks for cross-project access, CSRF, SSRF, Markdown XSS and prompt injection. See [docs/security.md](docs/security.md).

## Tests and performance

`npm test` runs against a real PostgreSQL. CI also enforces coverage thresholds on merge gating, events and the job queue, and compares the OpenAPI document and webhook payloads with committed snapshots. Measured results: [docs/performance.md](docs/performance.md).
