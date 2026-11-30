# Contributing

Thanks for looking. The fastest way to get a change merged is to make it
verifiable.

## Before you start

- Bugs: open an issue with the request/response or the failing test.
- Behaviour changes: say which test proves the new behaviour. A PR that only
  changes prose in `WORKLESS.md` is fine, but it must match the code.
- Do not add a step type, an endpoint or a template without its test.

## Local setup

```bash
cd backend && composer install && cp .env.example .env && php artisan key:generate && php artisan migrate
cd ../frontend && npm install
```

PostgreSQL is what CI uses. For a quick loop, SQLite is enough:

```bash
cd backend
DB_CONNECTION=sqlite DB_DATABASE=:memory: php artisan test
```

## The checks CI runs

| Check | Command |
|---|---|
| Backend suite (PostgreSQL) | `cd backend && php artisan test` |
| Frontend types | `cd frontend && npx tsc --noEmit` |
| Frontend lint | `cd frontend && npm run lint` |
| Frontend build | `cd frontend && npm run build` |
| Browser smoke (Playwright) | `cd frontend && npm run test:e2e` |

Run them before pushing; a red CI costs a round trip.

## Style

- PHP: Laravel conventions, no facades in models, no business logic in
  controllers beyond validation and shaping the response.
- TypeScript: no `any` (CI is clean of it), components stay small, API calls go
  through `src/lib/api.ts`.
- Commits: `type(scope): imperative summary`, one topic per commit, body explains
  the *why* and names the test that covers it.
- Migrations: portable between PostgreSQL and SQLite — no `USING` clauses, no
  driver-specific casts outside `DB::connection()->getDriverName()` branches.

## Pull requests

- One concern per PR. If you touch the engine and the UI, split it.
- Describe the failure mode you fixed, not the files you touched.
- Link the issue, and paste the test output that proves it.

## Reporting a security issue

Do not open a public issue — see [`SECURITY.md`](./SECURITY.md).
