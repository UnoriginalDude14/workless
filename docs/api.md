# API

All routes are under `/api`. Everything except `POST /auth/register`,
`POST /auth/login` and `POST /webhook/{token}` requires a Sanctum bearer token.

Full list, generated from the app itself:

```bash
cd backend && php artisan route:list --path=api      # 58 routes
```

## A real session

The transcript below was recorded against a local instance (SQLite,
`QUEUE_CONNECTION=sync`, `php artisan serve --port=8123`). Values are trimmed;
the token is a real one from that throwaway database.

### Register — creates the user, its workspace and its team

```bash
curl -s -X POST localhost:8123/api/auth/register \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  -d '{"name":"Demo","email":"demo@workless.test","password":"Password123!","password_confirmation":"Password123!","workspace_name":"Demo workspace"}'
```

```json
{"message":"Registration successful.","data":{
  "user":{"name":"Demo","email":"demo@workless.test","id":1},
  "token":"1|BNEpIcnOGyrZlcgLj8ua2IdqbI5Mb3b9qQXnGGPw10576695",
  "workspace":{"name":"Demo workspace","slug":"demo-workspace-fpf3","id":1}}}
```

```bash
TOKEN=1|BNEpIcnOGyrZlcgLj8ua2IdqbI5Mb3b9qQXnGGPw10576695
```

### Templates

```bash
curl -s localhost:8123/api/templates -H "Authorization: Bearer $TOKEN" -H 'Accept: application/json'
```

```
8 templates
- slack-notify       | Webhook → Slack                          | 2 steps
- ai-triage          | Triage IA → Discord                      | 3 steps
- daily-report       | Rapport quotidien par email              | 3 steps
- http-health-check  | Sonde HTTP → alerte                      | 4 steps
- ai-email-summary   | Résumé IA → email                        | 3 steps
- sql-digest         | Digest SQL quotidien                     | 4 steps
- approval-publish   | Brouillon IA → validation → publication   | 5 steps
- loop-batch         | Lot de lignes → API                      | 5 steps
```

```bash
curl -s -X POST localhost:8123/api/templates/ai-triage -H "Authorization: Bearer $TOKEN"
# 201 {"message":"Workflow created from template.","data":{"id":1,"name":"Triage IA → Discord",...},
#      "rev":"656ce63ff3b68a7c5b1a4cc950e2585e44c3dbe2ea1c21b98d43503d48e0d9fd"}
```

### Build a two-step workflow by hand

```bash
curl -s -X POST localhost:8123/api/workflows -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  --data-raw '{"name":"Smoke: hello","description":"Deux etapes, aucune dependance externe","status":"active"}'
# 201 {"data":{"id":2,"name":"Smoke: hello","status":"active",...}}
```

```bash
# a schedule trigger (never executed) and a transform step
curl -s -X POST localhost:8123/api/workflows/2/steps -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  --data-raw '{"step_type":"schedule","label":"Chaque matin","position_x":0,"position_y":100,"config":{}}'
# 201 {"data":{"id":4,...}}

curl -s -X POST localhost:8123/api/workflows/2/steps -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  --data-raw '{"step_type":"transform","label":"Dire bonjour","position_x":260,"position_y":100,"config":{"operation":"format","template":"hello from workless"}}'
# 201 {"data":{"id":5,...}}

curl -s -X POST localhost:8123/api/workflows/2/step-connections -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  --data-raw '{"source_step_id":4,"target_step_id":5}'
# 201 {"message":"Connection created.","data":{"type":"success","source_step_id":4,"target_step_id":5}}
```

### Run it

```bash
curl -s -X POST localhost:8123/api/workflows/2/execute -H "Authorization: Bearer $TOKEN"
# 201 {"message":"Execution created.","data":{"workflow_id":2,"status":"pending","id":1}}

curl -s localhost:8123/api/executions/1 -H "Authorization: Bearer $TOKEN"
```

```
status: completed | duration_ms: 706
 - Dire bonjour | completed | {"success": true, "result": "hello from workless", "operation": "format", "attempts": 1}
```

Only one step result: the `schedule` node was used as an entry point and never
executed. That is the documented behaviour, and it is asserted in
`TemplateTest::test_a_schedule_trigger_does_not_execute_as_a_step`.

### The audit pack

```bash
curl -s localhost:8123/api/executions/1/audit -H "Authorization: Bearer $TOKEN" -o pack.json
```

`GET /api/executions/{id}/audit` is the artefact you hand to someone who asks
"show me what ran": the pinned definition, the execution row, every step result
with its attempt count, and the logs. Nothing secret is included — integrations
are never resolved. It is served as a download
(`Content-Disposition: attachment`).

The shape is published as [`audit.schema.json`](audit.schema.json) (JSON Schema
draft-07), so a downstream tool validates the pack instead of reverse-engineering
it. `AuditSchemaTest` generates a real pack and fails when the two drift; bumping
the `schema` string without publishing a new file fails it too.

`POST /api/executions/{id}/replay` runs the pinned definition again, not the
current graph — edit the workflow and the replay still executes what the source
run executed.

### Numbers

```bash
curl -s 'localhost:8123/api/analytics/summary?days=7' -H "Authorization: Bearer $TOKEN"
```

```json
{"data":{"window_days":7,"totals":{
  "workflows":1,"active_workflows":0,"executions":0,
  "succeeded":0,"failed":0,"running":0,
  "success_rate":null,"avg_duration_ms":null,"median_duration_ms":null}}}
```

Zeroes here were read *before* the run above; after it, `executions` is 1 and
`success_rate` is `100`. The point of the endpoint is that it never invents a
number: with no data it returns `null`, not `0 %`.

### Refusals worth knowing

```bash
curl -s localhost:8123/api/workflows        # no token, no Accept header
# 401 {"message":"Unauthenticated."}

# an edge that would close a loop
# 422 {"message":"This connection would create a cycle."}
# the same edge twice
# 409 {"message":"This connection already exists."}
# a stale graph revision on write
# 409 {"message":"This workflow changed since you loaded it. Reload before saving.","rev":"<current rev>"}
# retrying a run that is still going
# 422 {"message":"Only finished executions can be retried."}
# replay an execution with the definition it used, even after the workflow changed
curl -s -X POST localhost:8000/api/executions/1/replay \
  -H "Authorization: Bearer $TOKEN"
# 201 {"message":"Replay started.","data":{"id":7,"workflow_id":9,...},"replayed_from":1}
# 422 {"message":"Only finished executions can be replayed."}
# 422 {"message":"This execution has no pinned definition to replay."}

# version history: what the workflow was, and going back to it
curl -s localhost:8000/api/workflows/1/versions -H "Authorization: Bearer $TOKEN"
# 200 {"data":[{"version_number":7,"steps":3,"executions_count":12,"is_current":true}, ...]}

curl -s localhost:8000/api/workflows/1/versions/42 -H "Authorization: Bearer $TOKEN"
# 200 {"data":{"version_number":3,"definition":{"steps":[...],"connections":[...]}}}

curl -s -X POST localhost:8000/api/workflows/1/versions/42/restore \
  -H "Authorization: Bearer $TOKEN"
# 200 {"message":"Restored version 3 as version 8.","data":{"restored_from":3,"version":8,...}}
# 409 while an execution is running · 422 if that version has no steps

# compare this run with another one of the same workflow (default: last success)
curl -s "localhost:8000/api/executions/1/compare?with=2" \
  -H "Authorization: Bearer $TOKEN"
# 200 {"data":{"left":{...},"right":{...},"same_definition":true,
#           "first_divergence":{"step_id":12,"label":"Notify",
#                               "left_status":"failed","right_status":"completed"},
#           "steps":[{"step_id":11,...,"same_output":true}, ...]}}
# 422 {"message":"Both executions must belong to the same workflow."}

# the audit pack: definition + inputs + step results + logs, as a file
curl -sJ localhost:8000/api/executions/1/audit -H "Authorization: Bearer $TOKEN"
# writes workless-execution-1.audit.json (schema workless.execution.audit/v1)

# watch a run live: server-sent events, one `snapshot` frame per change
curl -N -s localhost:8000/api/executions/1/stream \
  -H "Authorization: Bearer $TOKEN" -H 'Accept: text/event-stream'
# retry: 2000
# event: snapshot
# data: {"data":{"id":1,"status":"running","step_results":[…],"logs":[…]}}
# event: end          <- sent once the status is terminal, or after 120 s

# integrations carry their fields inside a `config` object
curl -s -X POST localhost:8000/api/integrations/slack/connect \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"config":{"webhook_url":"https://hooks.slack.com/services/T/B/X"}}'
# 201 {"message":"Integration connected.","data":{"type":"slack", ...}}
# the flat body {"webhook_url": "..."} is a 422

# deploying or running a graph with no step
# 422 {"message":"A workflow needs at least one step before it can be deployed."}
# 422 {"message":"This workflow has no steps to run."}
```

## Conventions

- Errors are JSON on any `/api/*` path, whatever the `Accept` header.
- Lists are paginated: `{"data":[…],"current_page":1,"last_page":1,"total":n}`.
- A workflow read returns `rev`; send it back on writes you want to guard.
- Authenticated routes are throttled (`120/min` per user); the four work-creating writes (`execute`, `retry`, `replay`, `import`) are capped at `60/min`. A `429` carries a `Retry-After` header.
