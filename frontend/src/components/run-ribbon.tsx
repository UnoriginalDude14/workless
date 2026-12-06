import type { ExecutionStepResult } from "@/types";

/**
 * The run as a strip: one block per step, in order, coloured by what happened.
 * A list of steps tells you *what* ran; the strip tells you *where* it broke
 * before you read a single label — which is the whole argument of the product.
 */
const INK: Record<string, string> = {
  completed: "bg-ok",
  failed: "bg-brick",
  running: "bg-ochre",
  skipped: "bg-rule-strong",
  pending: "bg-raised",
};

export function RunRibbon({ steps }: { steps: ExecutionStepResult[] }) {
  if (!steps.length) return null;

  // A loop body runs several times per step; the strip shows the first pass so
  // the shape stays readable, and says so.
  const byStep = new Map<number, ExecutionStepResult>();
  for (const step of steps) {
    if (!byStep.has(step.step_id) || (step.pass ?? 1) === 1) byStep.set(step.step_id, step);
  }
  const ordered = [...byStep.values()].sort((a, b) => a.id - b.id);
  const passes = Math.max(...steps.map((step) => step.pass ?? 1), 1);

  // The strip draws the run to scale: a block's width is the time that step
  // actually took. It only does so when every step has a start *and* an end —
  // on a run still in flight, or one whose timestamps were never written, equal
  // blocks are the honest picture, so the header says which one you are reading.
  const measured = ordered.map((step) => {
    if (!step.started_at || !step.completed_at) return null;
    const ms = new Date(step.completed_at).getTime() - new Date(step.started_at).getTime();
    return Number.isFinite(ms) && ms >= 0 ? ms : null;
  });
  const totalMs = measured.every((value) => value !== null)
    ? measured.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    : 0;
  const scaled = totalMs > 0;

  const broken = ordered.find((step) => step.status === "failed");

  return (
    <section aria-label="Déroulé de l'exécution" className="border-b border-rule px-6 py-4">
      <div className="flex items-baseline justify-between">
        <p className="eyebrow">déroulé</p>
        <p className="font-mono text-[10px] text-faint">
          {ordered.length} étape(s)
          {passes > 1 ? ` · ${passes} passages` : ""}
          {broken
            ? ` · rupture à l'étape ${ordered.indexOf(broken) + 1}`
            : " · aucune rupture"}
          {scaled ? " · largeur = durée" : ""}
        </p>
      </div>

      <ol className="mt-3 flex items-stretch gap-[3px]">
        {ordered.map((step, index) => {
          const label = step.step?.label || `Étape #${step.step_id}`;
          const state = step.status;
          return (
            <li
              key={step.id}
              className={"min-w-0 " + (scaled ? "min-w-[3px]" : "flex-1")}
              style={
                scaled
                  ? {
                      flexBasis: 0,
                      flexGrow: Math.max((measured[index] ?? 0) / totalMs, 0.004),
                    }
                  : undefined
              }
            >
              <a
                href={`#step-${step.id}`}
                title={`${String(index + 1).padStart(2, "0")} · ${label} — ${state}`}
                aria-label={`Étape ${index + 1} : ${label}, ${state}`}
                className="block"
              >
                <span
                  className={
                    "block h-7 w-full transition-opacity hover:opacity-80 " +
                    (INK[state] ?? "bg-raised") +
                    (state === "failed" ? " outline outline-1 outline-offset-2 outline-brick" : "")
                  }
                />
                <span aria-hidden className="mt-1.5 block truncate font-mono text-[9px] tabular-nums text-faint">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
