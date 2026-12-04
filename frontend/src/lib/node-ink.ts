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
