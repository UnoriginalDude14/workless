#!/usr/bin/env node
/**
 * A stand-in for `hermes` in the bridge's tests: it reads the wait out of the
 * prompt (`sleep:800`) and answers after it. Everything the bridge does with a
 * real agent — one argv entry, a killed process, an empty answer — can be
 * exercised without a model.
 */

// Under a shebang the arguments start at 2 with the bridge's own `-z`,
// so the prompt is everything after it.
const prompt = process.argv.slice(2).join(" ");
const match = /sleep:(\d+)/.exec(prompt);
const ms = match ? Number(match[1]) : 10;

if (prompt.includes("fail")) {
  process.stderr.write("the fake agent was asked to fail");
  process.exit(2);
}

setTimeout(() => {
  process.stdout.write(`reply to ${prompt.length} characters`);
}, ms);
