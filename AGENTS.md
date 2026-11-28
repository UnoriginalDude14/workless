# Workless — Agent Guide

Context file for coding agents working in this repository. Every statement here
is checkable in the tree; when something changes, change this file in the same
commit.

## Layout

```
backend/                Laravel 13 API, owns the graph and runs it
  app/Http/Controllers/Api/   one controller per resource (13 files)
  app/Http/Middleware/         SetCurrentWorkspace
  app/Jobs/DispatcherJob.php   the dispatch loop
  app/Models/                  17 Eloquent models
  app/Services/StepRunner/     one runner per step type + StepRunnerService
  config/templates.php         the 8 starter workflows
  database/migrations/         29 migrations
  routes/api.php               50 routes under /api
  tests/Feature, tests/Unit    PHPUnit; the source of truth for behaviour
frontend/               Next.js 16 App Router client (React Flow canvas)
  src/lib/api.ts              typed API client (and the auth gap, see below)
  src/store/workflowStore.ts  Zustand canvas store
  src/app/dashboard/          pages: workflows, executions, analytics, queue, schedules
docs/                   architecture.md, api.md
WORKLESS.md             the full specification
```

## Commands

```bash
# backend
cd backend
php artisan test                                  # 152 tests, 672 assertions
php artisan route:list --path=api                 # 50 routes
php artisan migrate

# tests against SQLite instead of PostgreSQL
DB_CONNECTION=sqlite DB_DATABASE=:memory: php artisan test

# frontend
cd frontend
npm run lint        # ESLint: errors fail CI, the 5 existing warnings do not
npx tsc --noEmit
npm run build       # must keep output: "standalone" for the Docker image
```

CI (`.github/workflows/ci.yml`) runs the backend suite against a real PostgreSQL
service and builds the frontend. It does not build Docker images.

## Rules that keep the engine honest

- **A step type exists only if a runner exists.** `StepRunnerService` maps every
  type; `TemplateTest` fails when a template references a type with no runner and
  no trigger exemption. Never document a type you did not register.
- **Triggers are not executed.** `DispatcherJob::TRIGGER_TYPES` (`webhook`,
  `schedule`) are skipped for entry resolution and dependency checks.
- **Runner failures are data, not exceptions.** A runner returns
  `['success' => false, 'error' => '…']`; the dispatcher records it. Throwing
  breaks the run and skips the error port.
- **No cycle, no duplicate edge.** `StepConnectionController` rejects both (422 /
  409); the dispatcher would otherwise loop.
- **Every write can be guarded by `rev`.** `Workflow::revision()` is a sha256 over
  workflow + steps + connections; a mismatch is a 409, never an overwrite.
- **Secrets never enter logs or API responses.** `Integration` exposes decrypted
  config only through its accessor and hides `config_encrypted`.

## Frontend reality

`frontend/src/lib/api.ts` does **not** send an `Authorization` header, so the UI
cannot call the protected API yet. Do not write docs or demos that imply
otherwise. The builder's save is a reconcile (create/update/delete steps, then
diff connections) — keep it that way, it is what makes new nodes persist.

## Known gaps

- Client authentication (Sanctum token storage + a login page).
- No WebSocket layer: the builder polls `GET /executions/{id}`.
- Docker images are defined but not built in CI.
