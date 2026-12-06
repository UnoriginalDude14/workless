/**
 * Semantic and category ink for canvas nodes.
 *
 * When a step has an active/finished execution status, status wins.
 * When idle, a subtle category accent identifies the step type without
 * turning the canvas into a neon rainbow.
 */
export function nodeAccent(stepType?: string): string {
  switch (stepType) {
    case "trigger":
    case "schedule":
    case "webhook":
      return "#34d399"; // emerald — entry points
    case "condition":
    case "loop":
    case "delay":
    case "approval":
      return "#fbbf24"; // amber — flow control
    case "ai":
    case "agent":
      return "#a78bfa"; // violet — intelligence
    case "error_handler":
      return "#f43f5e"; // crimson — error handling
    default:
      return "#60a5fa"; // cobalt — actions & integrations
  }
}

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
      return "var(--color-rule-strong)";
  }
}

export function nodeBorder(status?: string, stepType?: string): string {
  if (status && status !== "idle") return nodeInk(status);
  return stepType ? `color-mix(in srgb, ${nodeAccent(stepType)} 42%, var(--color-rule-strong))` : "var(--color-rule-strong)";
}

/** The 18% wash behind a node's glyph. */
export function nodeTint(status?: string, stepType?: string): string {
  if (status === "failed") return "color-mix(in srgb, var(--color-brick) 18%, transparent)";
  if (status === "completed") return "color-mix(in srgb, var(--color-ok) 18%, transparent)";
  if (status === "running" || status === "paused") {
    return "color-mix(in srgb, var(--color-ochre) 18%, transparent)";
  }
  if (stepType) {
    return `color-mix(in srgb, ${nodeAccent(stepType)} 14%, transparent)`;
  }

  return "color-mix(in srgb, var(--color-rule-strong) 20%, transparent)";
}
