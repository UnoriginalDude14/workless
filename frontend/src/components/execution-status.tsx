import { STATUS_INK, STATUS_LABELS } from "@/lib/status-styles";

/**
 * A status as a clean dot + French label. Colour strictly denotes run outcome
 * (emerald = succeeded, crimson = failed, amber = active/partial, zinc = idle).
 */
export function ExecutionStatus({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  return (
    <span className={["stamp", STATUS_INK[status] ?? "text-muted"].join(" ")}>
      {label ?? STATUS_LABELS[status] ?? status.replace(/_/g, " ")}
    </span>
  );
}
