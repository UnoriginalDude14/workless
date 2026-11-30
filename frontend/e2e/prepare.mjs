/**
 * Rebuilds the throwaway SQLite database the E2E suite runs against, so a run
 * never inherits state from the previous one.
 */
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

const backend = path.resolve(import.meta.dirname, "../../backend");
const dbPath = path.join(backend, "database/e2e.sqlite");

if (existsSync(dbPath)) rmSync(dbPath);

execFileSync("php", ["artisan", "migrate:fresh", "--force", "--no-interaction"], {
  cwd: backend,
  stdio: "inherit",
  env: {
    ...process.env,
    APP_KEY: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    APP_ENV: "testing",
    DB_CONNECTION: "sqlite",
    DB_DATABASE: dbPath,
    CACHE_STORE: "array",
    SESSION_DRIVER: "array",
    QUEUE_CONNECTION: "sync",
  },
});
