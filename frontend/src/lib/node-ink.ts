/**
 * The ink a node wears on the canvas, from the run's status.
 *
 * A node card used to carry the old palette in raw hex — `#3b82f6` for running,
 * `#22c55e` for completed, `#8b5cf6` when idle — so the canvas drifted away from
 * the rest of the interface the moment the design changed. Everything here
 * points at a `--color-*` custom property instead: one place to change, and the
 * canvas follows.
 */
export function nodeInk(status?: string): string {
  switch (status) {
    case "completed":
      return "var(--color-ok)";
    case "failed":
      return "var(--color-brick)";
    case "running":
    case "paused":
      return "var(--color-ochre)";
    case "pending":
      return "var(--color-faint)";
    case "skipped":
      return "var(--color-idle)";
    default:
      // Idle: no run yet. Quiet on purpose — a graph of saturated borders reads
      // as "everything is happening" when nothing is.
      return "var(--color-rule-strong)";
  }
}

/** The 18% wash behind a node's glyph, on the same ink as its border. */
export function nodeTint(status?: string): string {
  const ink = nodeInk(status);

  if (status === "failed") return "color-mix(in srgb, var(--color-brick) 22%, transparent)";
  if (status === "completed") return "color-mix(in srgb, var(--color-ok) 22%, transparent)";
  if (status === "running" || status === "paused") {
    return "color-mix(in srgb, var(--color-ochre) 22%, transparent)";
  }

  return `color-mix(in srgb, ${ink} 22%, transparent)`;
}

/**
 * The colour a node wears when nothing is running.
 *
 * Status ink answers "what is happening"; a graph where every idle node is the
 * same grey hairline answers nothing at all. Type is what the reader is looking
 * at before a run: a trigger is green, a condition pink, an AI step violet, the
 * plumbing blue. Same colours as the canvas before the ledger rewrite.
 */
const ACCENTS: Record<string, string> = {
  trigger: "#3ddc84",
  webhook: "#3ddc84",
  schedule: "#3ddc84",
  condition: "#f472b6",
  ai: "#a78bfa",
  ai_agent: "#a78bfa",
  transform: "#38bdf8",
  code: "#38bdf8",
  approval: "#fbbf24",
  email: "#60a5fa",
  http_request: "#60a5fa",
  delay: "#94a3b8",
  error_handler: "#f87171",
  sub_workflow: "#e879f9",
  file_upload: "#e879f9",
  database_query: "#e879f9",
};

export function nodeAccent(stepType?: string): string {
  return ACCENTS[stepType ?? ""] ?? "#8a8577";
}

/** Running ink wins; otherwise the node shows what it is. */
export function nodeBorder(status: string | undefined, stepType: string | undefined): string {
  return status ? nodeInk(status) : nodeAccent(stepType);
}
