# Security

## Reporting

Open a private advisory on GitHub
(<https://github.com/iruzen-dono/workless/security/advisories/new>) or email the
maintainer listed on the GitHub profile. Please do not open a public issue for a
vulnerability.

Expect an answer within a few days. If the report is valid, the fix and an
advisory are published together.

## Scope

Anything that lets one workspace read or act on another workspace's data, that
leaks a credential, or that escapes the code step's sandbox is in scope.

## What is already enforced

| Area | Control |
|---|---|
| Multi-tenancy | Every query is scoped through `SetCurrentWorkspace`; a cross-workspace id returns 404, not 403 |
| Roles | `EnsureRole` (`role:admin`) guards destructive, credential and queue operations; a member gets 403 |
| Abuse | Login 5/min per email + IP, registration 10/h per IP, public webhooks 60/min per token + IP |
| Webhooks | `X-Workless-Signature` (HMAC-SHA256) compared in constant time; `Idempotency-Key` prevents replays |
| Credentials | `integrations.config_encrypted` is encrypted with `APP_KEY` and never serialised |
| SQL step | `SELECT`/`WITH` only; DML, DDL, `SELECT INTO` and stacked statements are refused before the database is touched |
| File step | Writes only inside a configured disk, path traversal refused |
| Sub-workflows | Recursion guard `_workflow_depth` (default 3) |
| API errors | JSON on every `/api/*` path, so nothing falls back to an HTML stack trace |

## Known weak points (not vulnerabilities, but be aware)

- The `code` step runs JavaScript in a Node `vm` — process-level isolation, not a
  container. Do not use it for untrusted code from third parties.
- A leaked webhook token can still drive its workflow up to the throttle (60/min)
  until the owner rotates the secret.
