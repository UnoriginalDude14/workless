import { toast } from "sonner";

/** Where a notification can send the reader: the builder's router. */
type Navigator = { push: (href: string) => void };

export function executionHref(id: number | string): string {
  return `/dashboard/executions/${id}`;
}

/**
 * One notification per run, and every one of them opens the run.
 *
 * The toast used to inform and vanish: "Workflow en cours d'exécution..." gave
 * no way to reach the execution it was talking about, and a finished run
 * announced its status without letting you act on it (#114). The link is the
 * point — a notification that leads nowhere is a log line with a font.
 */
export function announceExecution(
  router: Navigator,
  id: number | string,
  status?: string
) {
  const href = executionHref(id);
  const action = { label: "Voir le détail", onClick: () => router.push(href) };

  switch (status) {
    case "failed":
      return toast.error("Exécution échouée", {
        action,
        description: "L'étape qui a cassé est nommée dans le run.",
      });
    case "cancelled":
      return toast.info("Exécution annulée", { action });
    case "completed":
      return toast.success("Exécution terminée", { action });
    default:
      return toast.success("Workflow en cours d'exécution…", { action });
  }
}
