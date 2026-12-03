# Step reference

Every step is a node in the graph. A run executes them in dependency order; each one
receives the previous step's output as its **input** and returns an array that becomes
the next step's input.

**Interpolation.** Any string config value can reference the input with
`{{path.to.value}}` (dot path, as in `data_get()`) and `{{input}}` (the whole input as
JSON). Example: `"url": "https://api.example.com/orders/{{id}}"`.

**Whitespace.** Framework middleware (`TrimStrings`) trims every string input, so a
config value keeps no leading or trailing space — `"prefix": "hello "` is stored as
`"hello"`. When a space matters, put it inside the value (`"hello world"`) or let
interpolation add the separator.

A step that returns `success: false` fails the run at that step — the execution keeps
the error and the attempt count, and can be retried from there. Steps with an `error`
port can route failures instead.

The types below ship with Workless — the ones `StepRunnerService` builds in. An instance
can add its own through configuration (see "Writing a new step type" at the end); those
are listed by `GET /api/steps/types` with `built_in: false` and appear in the builder's
palette under "Types de cette instance".

| Type | Alias | What it does | Needs |
|---|---|---|---|
| `http_request` | — | any HTTP call | `url` |
| `condition` | — | branch on a value | `field` |
| `delay` | — | pause the run | — |
| `email` | `email_send` | send a mail over SMTP | `to`, `body` |
| `slack_message` | — | post to a Slack webhook | webhook URL, `text` |
| `discord_message` | — | post to a Discord webhook | webhook URL, `content` |
| `telegram_message` | — | send via a bot | `bot_token`, `chat_id`, `text` |
| `transform` | — | reshape the input | `operation` |
| `error_handler` | — | catch a failure on the error port | — |
| `code` | — | run JavaScript (opt-in) | `code` |
| `approval` | — | pause for a human decision | — |
| `ai` | — | one model completion | `prompt` |
| `database_query` | — | read a table, scoped | `table` |
| `sub_workflow` | — | run another workflow | `workflow_id` or `workflow` |
| `file_upload` | — | write a file to a disk | `path`, content |
| `loop` | — | iterate with a stop condition | — |
| `agent` | — | hand a task to an agent that has tools (opt-in) | `prompt` |

---

## `http_request`

| Key | Required | Default | Notes |
|---|---|---|---|
| `url` | **yes** | — | must be reachable from the **backend container**, not your browser |
| `method` | no | `GET` | |
| `headers` | no | `[]` | object |
| `body` | no | `null` | string or object |
| `timeout` | no | — | seconds |

**Returns:** `status`, `headers`, `body`, `json` (decoded when the response is JSON),
`data` (the decoded body, or the raw body).

**Fails when:** cURL errors (`cURL error 7: Failed to connect…`), or the response is not
2xx — the error is `HTTP 404: <first 400 bytes of the body>`.

```json
{ "method": "GET", "url": "https://api.github.com/repos/{{owner}}/{{repo}}" }
```

---

## `condition`

Branches the graph: the step succeeds or fails depending on the test, and the two
outgoing ports (`success` / `error`) decide where the run continues.

| Key | Required | Default | Notes |
|---|---|---|---|
| `field` | **yes** | — | dot path into the input, e.g. `status` or `user.email` |
| `operator` | no | `equals` | see below |
| `value` | no | `null` | compared against the field |

**Operators:** `equals` (`==`), `not_equals` (`!=`), `gt` (`>`), `gte` (`>=`),
`lt` (`<`), `lte` (`<=`), `contains`, `not_contains`, `starts_with`, `ends_with`,
`is_empty`, `is_not_empty`, `in_array`, `not_in_array`. An unknown operator is `false`,
never a silent pass.

**Returns:** `result` (the boolean), `field`, `operator`, `expected`, `actual`.

```json
{ "field": "status", "operator": "equals", "value": 200 }
```

---

## `delay`

| Key | Required | Default |
|---|---|---|
| `delay_seconds` | no | `0` |

**Returns:** `delayed_seconds`.

---

## `email` / `email_send`

Sends mail through the workspace's `smtp` integration when one is connected; otherwise
through the application mailer. Both exist so old workflows keep working.

| Key | Required | Default |
|---|---|---|
| `to` | **yes** | — |
| `subject` | no | `No Subject` |
| `body` | **yes** | — |
| `from_name` | no | — |
| `host`, `port`, `username`, `password`, `encryption` | no | `587`, `tls` | only used when no `smtp` integration is connected |

**Returns:** `to`, `subject`, `transport` (`integration` or `application`).

---

## `slack_message`

| Key | Required | Default |
|---|---|---|
| `webhook_url` (or `url`) | **yes** | — |
| `text` (or `message`) | **yes** | — |
| `blocks` | no | — Slack Block Kit array |
| `mrkdwn` | no | — |

**Returns:** `status`, `text`, `response`.

**Fails when:** Slack answers non-2xx — the error carries Slack's own message, e.g.
`Slack returned HTTP 404: no_team` (a webhook URL from another workspace).

---

## `discord_message`

| Key | Required | Default |
|---|---|---|
| `webhook_url` (or `url`) | **yes** | — |
| `content` (or `message`) | **yes** | — |
| `embeds` | no | — |

**Returns:** `status`, `message_id`, `channel_id`, `content`.

---

## `telegram_message`

| Key | Required | Default |
|---|---|---|
| `bot_token` | **yes** | — |
| `chat_id` | **yes** | — |
| `text` (or `message`) | **yes** | — |
| `parse_mode` | no | — `Markdown` / `HTML` |
| `disable_web_page_preview` | no | — |

**Returns:** `message_id`, `chat_id`, `text`, `description` on failure.

---

## `transform`

Reshapes the input without touching the network.

| Key | Required | Default | Notes |
|---|---|---|---|
| `operation` | no | `json_path` | see below |
| `source_field` (or `field`) | depends | — | dot path read from the input |

**Operations:**

| `operation` | Behaviour | Extra keys |
|---|---|---|
| `json_path` | read `source_field` from the input | — |
| `concat` | join several fields | `fields` (array), `separator` |
| `format` | fill a template with `{{key}}` from the input | `template` |
| `upper` / `lower` / `trim` | string transform of `source_field` | — |
| `prefix_suffix` | wrap `source_field` | `prefix`, `suffix` |

**Returns:** `result`, `operation`.

---

## `error_handler`

Placed on the **error port** of a step. It receives the failure instead of the run
stopping.

**Returns:** `caught_error`, `error_message`, `error_step`, `error_step_type`,
`handled_at` — everything you need to notify someone without reading logs.

---

## `code`

Runs JavaScript in a `node:vm` context. **Off by default** and not a security sandbox:
see `README.md#known-limitations`. Enable with `WORKLESS_CODE_STEP_ENABLED=true`.

| Key | Required | Default |
|---|---|---|
| `code` | **yes** | — |
| `timeout` | no | `5000` ms |

**Returns:** `stdout`, `duration_ms`, and the parsed value when the script returns JSON.

**Fails when:** the instance has the step disabled — the message says
`The code step is disabled on this instance. Set WORKLESS_CODE_STEP_ENABLED=true…`, the
same pattern as an unconfigured integration.

---

## `approval`

Pauses the execution and waits for a human. The run appears in the approvals page; the
answer resumes it.

| Key | Required | Default |
|---|---|---|
| `message` | no | `Do you approve this action?` |
| `approval_options` | no | `["approve", …]` |

**Returns:** `approval_required`, `approval_message`, `options`, `input_snapshot`.

---

## `ai`

One model completion. A key stored on the workspace's Integrations page wins over
`api_key` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`.

| Key | Required | Default |
|---|---|---|
| `prompt` | **yes** | `''` |
| `provider` | no | `openai` (`anthropic` also supported) |
| `model` | no | provider default |
| `system` | no | — |
| `api_key`, `base_url`, `max_tokens`, `temperature`, `timeout` | no | — |

**Returns:** `content`, `completion_tokens`.

---

## `database_query`

Read rows from one of the engine's own tables, scoped to the caller's workspace.

| Key | Required | Default | Notes |
|---|---|---|---|
| `table` | **yes** | — | one of `executions`, `schedules`, `steps`, `workflows` |
| `columns` | no | `*` | comma-separated column names — an expression is refused |
| `filter_column` / `filter_value` | no | — | one equality filter |
| `filters` | no | `[]` | list of `{column, operator, value}`; operator is one of `=` `!=` `<` `<=` `>` `>=` `like` |
| `order_by` | no | — | a column name |
| `direction` | no | `asc` | `asc` or `desc` |
| `limit` | no | `100` | capped at `1000`; `truncated` is set when the cap is reached |

**No SQL.** The step used to run whatever `SELECT` the config held, and `select *
from executions` returned every workspace's rows. The engine now builds the
statement: the workspace predicate is injected — `workspace_id = ?`, or through
the workflow for `executions`, `schedules` and `steps` — and a filter on
`workspace_id` is refused. A table outside the list, a column that is not a
plain name, and a chosen `connection` are refused too.

**Returns:** `rows`, `row_count`, `truncated`, `limit`, `duration_ms`.

A `like` filter keeps SQL's wildcards: `%` and `_` match anything, and there is no
`escape` clause. Use it for a prefix, not for an exact value that contains `_`.

The builder panel exposes one equality filter (`filter_column` / `filter_value`);
`filters` is for the API and for recipes.

```json
{ "table": "executions", "columns": "id, status", "filter_column": "status",
  "filter_value": "failed", "order_by": "id", "direction": "desc", "limit": 50 }
```

---

## `sub_workflow`

Runs another workflow and waits for the result — composition, not a queue hop.

| Key | Required | Default |
|---|---|---|
| `workflow_id` | one of the two | — |
| `workflow` | one of the two | — exact workflow name |
| `include_input` | no | `true` |
| `max_depth` | no | — guards runaway recursion |

**Returns:** `workflow_id`, `workflow_name`, `execution_id`, `status`, `depth`,
`input_data`, `triggered_by`.

**Fails when:** the workflow is not found (`Sub-workflow not found. Provide
workflow_id or an exact workflow name.`), or when the target is not deployed.

---

## `file_upload`

Writes a file to a Laravel filesystem disk.

| Key | Required | Default |
|---|---|---|
| `disk` | no | `local` |
| `path` | **yes** | — |
| `filename` | no | derived |
| `content` / `base64` / `raw` | one of them | — |
| `visibility` | no | disk default |

**Returns:** `path`, `bytes`, `disk`, `url` when the disk is public.

---

## `loop`

Re-runs the downstream branch until a condition holds or `max_iterations` is reached
(clamped to 1–50). The dispatcher keeps the counter through `_loop_iteration`.

| Key | Required | Default |
|---|---|---|
| `max_iterations` | no | `3` |
| `condition_field` | no | — |
| `condition_operator` | no | — same operators as `condition` |
| `condition_value` | no | — |

**Returns:** `loop_complete`, `_loop_iteration`, `_loop_total`, `_loop_exit_reason`.

---

## `agent`

Hands a task to an **agent** — something with tools, not a completion. Off by default:
an agent runs commands and reads files on the worker machine. See `docs/agent-integration.md` for
the reasoning and for adding a second agent.

| Key | Required | Default | Notes |
|---|---|---|---|
| `prompt` | **yes** | — | the task, as text |
| `provider` | no | `hermes` | `hermes` (CLI) or `openai-compatible` (HTTP) |
| `transport` | no | `cli` | only meaningful for `hermes` |
| `model` | no | provider default | |
| `toolsets` | no | — | CLI transport, e.g. `web,terminal` |
| `cwd` | no | app root | working directory of the agent |
| `base_url` | **http only** | — | e.g. `http://127.0.0.1:8765/v1` |
| `api_key` | no | `WORKLESS_AGENT_API_KEY` | http transport |
| `timeout` | no | `120` | seconds, then the process is killed |

**Returns:** `text`, `transport`, and for the CLI `exit_code`, `stderr`.

**Fails when:** the instance has it disabled
(`The agent step is disabled on this instance. Set WORKLESS_AGENT_ENABLED=true…`), the
prompt is empty, the binary is missing, the process exits non-zero (the message carries
its code and the first bytes of stderr), or the timeout is reached.

**Does not:** pass any flag from the config to the agent, or inherit the backend's
environment. Both are deliberate — see `docs/agent-integration.md`.

```json
{ "prompt": "List today's failed executions and summarise their errors.", "timeout": 180 }
```

---

## Writing a new step type

1. Implement `App\Services\StepRunner\StepRunnerInterface` —
   `run(array $input, array $config): array`.
2. Return `['success' => bool, ...]`; put anything the next step needs at the top level.
3. Use `InterpolatesInput` for `{{…}}` support, and `IntegrationResolver` to read the
   workspace's credentials instead of hardcoding a key.

Then register it, without touching the engine:

```php
// config/workless.php
'steps' => ['my_type' => App\Steps\MyRunner::class],
```

or, for a container, in the environment:

```bash
WORKLESS_STEPS='{"my_type":"App\\Steps\\MyRunner"}'
```

The class is resolved through the container, so it may declare constructor
dependencies. Registering an existing key **replaces** that type for this instance. A
class that does not implement the interface fails at boot, with the type and the class
in the message — not at the first run.

`GET /api/steps/types` lists what the instance can execute and flags the configured
ones with `built_in: false`.

**In the builder**, a configured type is drawn as a generic card (dashed border, its
type in small caps) and edited as raw JSON, because the panel has no form for fields it
does not know. That is deliberate: guessing a form is how a field ends up writing
`content` into a runner that reads `text`. What is missing is a schema each runner could
publish, so the palette and the panel could be generated — the honest state today.
