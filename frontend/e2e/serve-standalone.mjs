/**
 * Serves the production build the Docker image ships (`.next/standalone`).
 *
 * The E2E suite cannot use `next dev`: a dev server left running in this
 * directory holds `.next/dev/lock` and refuses to start a second one. Serving
 * the standalone output also proves that artifact actually runs.
 */
import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const standalone = path.join(root, ".next/standalone");

if (!existsSync(path.join(standalone, "server.js"))) {
  console.error("No standalone build found — run `npm run build` first.");
  process.exit(1);
}

// `next build` does not copy these into the standalone folder itself.
cpSync(path.join(root, ".next/static"), path.join(standalone, ".next/static"), { recursive: true });
if (existsSync(path.join(root, "public"))) {
  cpSync(path.join(root, "public"), path.join(standalone, "public"), { recursive: true });
}

process.env.PORT = process.env.PORT ?? "3100";
process.env.HOSTNAME = "localhost";

// ESM on Windows needs a file:// URL for an absolute path.
await import(pathToFileURL(path.join(standalone, "server.js")).href);
