/**
 * The bridge is a small serialized queue. These tests pin the three guards that
 * keep "small" from becoming "unbounded": a queue depth, a deadline measured
 * from arrival, and a health payload that says both.
 *
 *   node --test scripts/
 *
 * The fake agent is `scripts/fixtures/fake-agent.mjs`: it waits for the
 * `sleep:<ms>` it finds in the prompt and answers.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const bridgePath = join(here, "hermes-bridge.mjs");
const fakeAgent = join(here, "fixtures", "fake-agent.mjs");

/** Start the bridge on an OS-assigned port and wait until it says where. */
async function startBridge(args) {
  const child = spawn(process.execPath, [bridgePath, "--port", "0", ...args], {
    env: { ...process.env, HERMES_BIN: fakeAgent, BRIDGE_TOKEN: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const port = await new Promise((resolve, reject) => {
    let output = "";

    const timer = setTimeout(() => reject(new Error(`the bridge did not start: ${output}`)), 5_000);

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
      const match = /http:\/\/[^:]+:(\d+)/.exec(output);

      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });

    child.stderr.on("data", (chunk) => (output += chunk.toString()));
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`the bridge exited with ${code}: ${output}`));
    });
  });

  return { child, base: `http://127.0.0.1:${port}` };
}

function complete(base, prompt) {
  return fetch(`${base}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: prompt }] }),
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("health says how deep the queue may get and how long it waits", async (t) => {
  const { child, base } = await startBridge(["--max-queue", "3", "--queue-wait", "5"]);
  t.after(() => child.kill("SIGKILL"));

  const response = await fetch(`${base}/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.queue.max, 3);
  assert.equal(body.queue.wait_s, 5);
  assert.equal(body.queue.waiting, 0);
});

test("a full queue answers 429 instead of holding the request", async (t) => {
  const { child, base } = await startBridge(["--max-queue", "1"]);
  t.after(() => child.kill("SIGKILL"));

  const running = complete(base, "sleep:400");
  await sleep(80); // let the first request occupy the queue

  const refused = await complete(base, "sleep:10");

  assert.equal(refused.status, 429);
  assert.match((await refused.json()).error.message, /queued/);

  assert.equal((await running).status, 200);
});

test("a request that waits past its budget is answered 503, not run", async (t) => {
  const { child, base } = await startBridge(["--max-queue", "4", "--queue-wait", "1"]);
  t.after(() => child.kill("SIGKILL"));

  // The first run holds the queue longer than the second one's budget allows.
  const running = complete(base, "sleep:1300");
  await sleep(80);

  const expired = await complete(base, "sleep:10");

  assert.equal(expired.status, 503);
  assert.match((await expired.json()).error.message, /waited/);

  assert.equal((await running).status, 200);
});

test("one agent at a time: two requests are served in order", async (t) => {
  const { child, base } = await startBridge(["--max-queue", "4"]);
  t.after(() => child.kill("SIGKILL"));

  const started = Date.now();
  const [first, second] = await Promise.all([complete(base, "sleep:150"), complete(base, "sleep:150")]);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);

  const bodies = await Promise.all([first.json(), second.json()]);
  assert.match(bodies[0].choices[0].message.content, /^reply/);
  // Serialized: the second cannot have finished before the first did.
  assert.ok(Date.now() - started >= 300, "the two runs must not overlap");
});

test("a failing agent is a 502 with the exit code in the message", async (t) => {
  const { child, base } = await startBridge([]);
  t.after(() => child.kill("SIGKILL"));

  const response = await complete(base, "please fail");

  assert.equal(response.status, 502);
  assert.match((await response.json()).error.message, /exited with code 2/);
});
