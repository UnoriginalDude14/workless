import { STATUS_INK, STATUS_LABELS } from "@/lib/status-styles";

/**
 * A status as ink on paper: a 7px square and the word. No pill, no fill, no
 * icon — the colour is the only signal, so it stays legible at a glance in a
 * ruled table.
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
