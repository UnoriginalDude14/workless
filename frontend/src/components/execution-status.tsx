import { STATUS_INK, STATUS_LABELS } from "@/lib/status-styles";

/**
 * Sharp square status stamp: a 7px square + uppercase mono French label.
 * Emerald = réussi, crimson = échoué, gold/ochre = en cours / en pause.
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
