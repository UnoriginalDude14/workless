#!/usr/bin/env node
/**
 * hermes-bridge — expose a local Hermes agent as an OpenAI-compatible endpoint.
 *
 * Why this exists: Workless in a container has no `hermes` binary, so the CLI
 * transport cannot work there. This bridge runs on the **host**, where Hermes is
 * installed, and answers `/v1/chat/completions` by running `hermes -z <prompt>`.
 * Point Workless at it:
 *
 *   WORKLESS_AGENT_PROVIDER=openai-compatible
 *   WORKLESS_AGENT_BASE_URL=http://host.docker.internal:8645/v1
 *
 * `hermes proxy` would be the obvious candidate, but it forwards to OAuth
 * upstreams (Nous, xAI) and only does chat; this keeps the agent's own tools.
 *
 * Guarantees, matching the ones the PHP side makes:
 * - the prompt is one argv entry, never a shell string;
 * - the child gets a minimal environment (the bridge's API keys are not passed);
 * - one agent at a time (queued), because a machine has one CPU budget;
 * - the queue has a depth and every request a deadline from the moment it
 *   arrives, so a caller that already gave up cannot start an agent later;
 * - a timeout kills the process.
 *
 * No dependencies: Node's standard library only.
 *
 *   node scripts/hermes-bridge.mjs [--port 8645] [--host 127.0.0.1] [--timeout 300]
 *                                  [--max-queue 8] [--queue-wait 30]
 *
 * Env: BRIDGE_TOKEN (optional bearer token), HERMES_BIN (default `hermes`),
 *      BRIDGE_MAX_QUEUE, BRIDGE_QUEUE_WAIT.
 */

import { createServer } from "node:http";
import { spawn } from "node:child_process";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, index, all) => {
    if (arg.startsWith("--")) pairs.push([arg.slice(2), all[index + 1] ?? ""]);
    return pairs;
  }, [])
);

const PORT = Number(args.port ?? process.env.BRIDGE_PORT ?? 8645);
const HOST = args.host ?? process.env.BRIDGE_HOST ?? "127.0.0.1";
const TIMEOUT_S = Number(args.timeout ?? process.env.BRIDGE_TIMEOUT ?? 300);
/** How many requests may wait behind the running one before we refuse (429). */
const MAX_QUEUE = Number(args["max-queue"] ?? process.env.BRIDGE_MAX_QUEUE ?? 8);
/** How long a request may wait in that queue before it gives up (503). */
const QUEUE_WAIT_S = Number(args["queue-wait"] ?? process.env.BRIDGE_QUEUE_WAIT ?? 30);
const TOKEN = process.env.BRIDGE_TOKEN ?? "";
const HERMES = process.env.HERMES_BIN ?? "hermes";

/** Only what a process needs to start: the bridge's own secrets stay here. */
function childEnv() {
  const keep = ["PATH", "HOME", "USERPROFILE", "SystemRoot", "SYSTEMROOT", "TMP", "TEMP", "LANG", "LC_ALL"];
  return Object.fromEntries(keep.filter((name) => process.env[name]).map((name) => [name, process.env[name]]));
}

/** Turn an OpenAI message list into the single prompt `hermes -z` expects. */
function transcript(messages) {
  const lines = [];

  for (const message of messages ?? []) {
    const role = message?.role ?? "user";
    const content = typeof message?.content === "string" ? message.content : "";

    if (content === "") continue;
    if (role === "system") lines.push(content);
    else if (role === "assistant") lines.push(`Assistant: ${content}`);
    else lines.push(`User: ${content}`);
  }

  return lines.join("\n\n").trim();
}

let queue = Promise.resolve();
let waiting = 0;

/** Spawn one agent and wait for it. Pure I/O: the queueing lives above. */
function spawnAgent(prompt) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(HERMES, ["-z", prompt], { env: childEnv(), windowsHide: true });

    let stdout = "";
    let stderr = "";
    let killed = false;

    const timer = setTimeout(() => {
      killed = true;
      child.kill("SIGKILL");
    }, TIMEOUT_S * 1000);

    child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk) => (stderr += chunk.toString()));

    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, error: `could not start ${HERMES}: ${error.message}`, status: 502 });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      const text = stdout.trim();

      if (killed) {
        resolve({ ok: false, error: `the agent did not answer within ${TIMEOUT_S}s and was killed`, status: 504 });
      } else if (code !== 0) {
        resolve({ ok: false, error: `agent exited with code ${code}: ${stderr.trim().slice(0, 500)}`, status: 502 });
      } else if (text === "") {
        resolve({ ok: false, error: "the agent returned nothing", status: 502 });
      } else {
        resolve({ ok: true, text, duration_ms: Date.now() - started });
      }
    });
  });
}

/**
 * Queue one run.
 *
 * `receivedAt` is when the request arrived, not when the child starts: a caller
 * that has been waiting longer than the queue budget is answered 503 instead of
 * being run for a client that is no longer listening.
 */
function runAgent(prompt, receivedAt) {
  waiting += 1;

  // One agent at a time: the machine has one CPU budget, and a container that
  // fires ten requests should queue, not fork ten models.
  const result = queue.then(() => {
    const waited = Date.now() - receivedAt;

    if (waited > QUEUE_WAIT_S * 1000) {
      return {
        ok: false,
        error: `this request waited ${Math.round(waited / 1000)}s for the agent, past its ${QUEUE_WAIT_S}s budget`,
        status: 503,
      };
    }

    return spawnAgent(prompt);
  });

  result.finally(() => {
    waiting -= 1;
  });
  queue = result.then(() => undefined, () => undefined);

  return result;
}

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const receivedAt = Date.now();
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);

  if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/v1/health")) {
    return send(res, 200, {
      ok: true,
      binary: HERMES,
      timeout_s: TIMEOUT_S,
      queue: { waiting, max: MAX_QUEUE, wait_s: QUEUE_WAIT_S },
    });
  }

  if (req.method !== "POST" || !url.pathname.endsWith("/chat/completions")) {
    return send(res, 404, { error: { message: `unknown route ${req.method} ${url.pathname}` } });
  }

  if (TOKEN !== "") {
    const header = req.headers.authorization ?? "";
    if (header !== `Bearer ${TOKEN}`) {
      return send(res, 401, { error: { message: "missing or wrong bearer token" } });
    }
  }

  // Bounded: an agent prompt is a few kilobytes, and an unbounded body is an
  // invitation to make the bridge eat memory.
  let raw = "";
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;

    if (size > 1_000_000) {
      res.writeHead(413, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "body larger than 1 MB" } }));
      req.destroy();

      return;
    }

    raw += chunk;
  }

  let payload;
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    return send(res, 400, { error: { message: "body is not valid JSON" } });
  }

  const prompt = transcript(payload.messages);

  if (prompt === "") {
    return send(res, 400, { error: { message: "no message content to send" } });
  }

  // Refuse rather than pile up work nobody is waiting for any more.
  if (waiting >= MAX_QUEUE) {
    return send(res, 429, {
      error: { message: `the bridge already has ${waiting} request(s) queued (max ${MAX_QUEUE}); retry later` },
    });
  }

  const result = await runAgent(prompt, receivedAt);

  if (!result.ok) {
    return send(res, result.status ?? 502, { error: { message: result.error } });
  }

  return send(res, 200, {
    id: `chatcmpl-bridge-${Date.now()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: payload.model ?? "hermes",
    choices: [{ index: 0, message: { role: "assistant", content: result.text }, finish_reason: "stop" }],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    bridge: { duration_ms: result.duration_ms },
  });
});

// A caller that went away must not keep a slot: without these, a dead socket
// holds the request (and the queue behind it) for Node's 5-minute default.
server.requestTimeout = (QUEUE_WAIT_S + TIMEOUT_S + 30) * 1000;
server.headersTimeout = 30_000;

server.listen(PORT, HOST, () => {
  const actual = server.address().port;
  console.log(
    `hermes-bridge on http://${HOST}:${actual} — agent: ${HERMES}, timeout: ${TIMEOUT_S}s, ` +
      `queue: ${MAX_QUEUE} waiting up to ${QUEUE_WAIT_S}s`
  );
  if (TOKEN === "") console.log("no BRIDGE_TOKEN set: anyone who can reach this port can run the agent");
});
