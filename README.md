# workless

**Open-source, self-hosted workflow engine.**  
Build, execute, and monitor complex automations — visual DAG builder, webhooks, scheduling, code blocks. A self-hosted alternative to Zapier / Make.com / n8n.

---

## 🚀 Features

- **Visual DAG builder** — Drag & drop workflow canvas powered by React Flow
- **Triggers** — Webhooks (replay-safe with `Idempotency-Key`), schedules (cron), manual, and event-based
- **Actions** — HTTP requests, AI/LLM calls (OpenAI-compatible, Anthropic, local Ollama), Discord/Slack/Telegram/email, read-only SQL, sub-workflows, file writes, code blocks, conditionals, delays, loops
- **Scheduling** — cron expressions checked every minute by `schedule:check` (no external scheduler)
- **Signed webhooks** — `X-Workless-Signature` (HMAC-SHA256) per trigger, secret encrypted at rest
- **Concurrency limits** — per-workflow `max_concurrent`; excess runs are requeued, never run in parallel
- **Retention** — nightly purge of finished executions older than `WORKLESS_RETENTION_DAYS`
- **Concurrency-safe saves** — every write carries a graph `rev`; a stale tab gets a 409 instead of overwriting
- **8 starter templates** — webhook→Slack, AI triage, SQL digest, approval→publish; instantiate into any workspace
- **Real analytics** — success rate, duration median, per-day series and top workflows computed from actual executions
- **Execution history** — every run with status, duration and error, plus retry that resumes at the failed step
- **Real-time monitoring** — Live execution logs via Laravel Reverb (WebSocket)
- **Multi-tenant** — Workspaces, teams, and role-based access
- **Plugin architecture** — Extend with custom step types and integrations
- **Self-hosted** — One-command deploy with Docker Compose

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Laravel 13, PostgreSQL 16, Redis 7 |
| **Frontend** | Next.js 16 (App Router), TypeScript, Tailwind CSS 4 |
| **Canvas** | React Flow (xyflow) — drag & drop DAG builder |
| **Real-time** | Laravel Reverb (WebSockets) |
| **Sandbox** | Docker — isolated code execution per step |
| **Auth** | Laravel Sanctum (API tokens + session) |
| **Infra** | Docker Compose, Nginx, MinIO (optional) |

## ⚡ Quick Start

```bash
# Clone
git clone https://github.com/iruzen-dono/workless.git
cd workless

# Start everything
docker compose up -d

# Open the builder
open http://localhost:3000
```

> 📖 **Full documentation → [`WORKLESS.md`](./WORKLESS.md)**
>
> Contains: architecture, data model, API reference, deployment guide, and integration patterns.

## 📦 What's Included

| Path | Description |
|------|-------------|
| [`WORKLESS.md`](./WORKLESS.md) | Full architecture & implementation guide |
| [`WORKLESS_RESEARCH.md`](./WORKLESS_RESEARCH.md) | Market research & competitive analysis |
| [`AGENTS.md`](./AGENTS.md) | Context file for AI coding agents |
| [`backend/`](./backend) | Laravel 13 API + queue workers |
| [`frontend/`](./frontend) | Next.js 16 app + React Flow canvas |
| [`docker-compose.yml`](./docker-compose.yml) | One-command infrastructure |
| [`Makefile`](./Makefile) | Dev shortcuts |

## 📄 License

MIT
