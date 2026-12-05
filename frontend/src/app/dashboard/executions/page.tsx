"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { executionsApi, ApiError } from "@/lib/api";
import { ChevronDown } from "lucide-react";
import { EXECUTION_FILTERS } from "@/lib/status-styles";
import { ExecutionStatus } from "@/components/execution-status";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import type { Execution } from "@/types";

function formatDuration(ms: number | null | undefined): string {
  if (!ms) return "—";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

function isFinished(execution: Execution): boolean {
  return ["completed", "completed_with_errors", "failed", "cancelled"].includes(execution.status);
}

/** A 2px mark on the left edge of the row: the run's state, read down the column. */
const STATUS_BAR: Record<string, string> = {
  completed: "border-l-ok",
  completed_with_errors: "border-l-ochre",
  failed: "border-l-brick",
  running: "border-l-ochre",
  paused: "border-l-ochre",
  cancelled: "border-l-rule-strong",
  pending: "border-l-rule-strong",
};

export default function ExecutionsPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  // One row opens at a time: a click on a failure should show the failure, not
  // send the reader hunting for it on another page.
  const [openId, setOpenId] = useState<number | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["executions", status, page],
    queryFn: () =>
      executionsApi.all({
        ...(status ? { status } : {}),
        page: String(page),
      }),
    placeholderData: (prev) => prev,
  });

  const retry = useMutation({
    mutationFn: (id: number) => executionsApi.retry(id),
    onSuccess: (result) => {
      toast.success(
        result.resumed_from_step_id
          ? `Rejeu lancé depuis l'étape #${result.resumed_from_step_id}`
          : "Rejeu lancé depuis le début"
      );
      queryClient.invalidateQueries({ queryKey: ["executions"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const cancel = useMutation({
    mutationFn: (id: number) => executionsApi.cancel(id),
    onSuccess: () => {
      toast.success("Exécution annulée");
      queryClient.invalidateQueries({ queryKey: ["executions"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const executions: Execution[] = data?.data ?? [];

  // Runs that are still going get their own SSE stream, so a workflow started
  // from the builder stops saying "pending" here without a reload. Only the
  // active rows are streamed: a finished run cannot change any more.
  const [live, setLive] = useState<Record<number, Execution>>({});
  const activeIds = executions
    .filter((execution) => ["pending", "running", "paused"].includes(execution.status))
    .map((execution) => execution.id)
    .join(",");

  useEffect(() => {
    if (!activeIds) return;

    const stops = activeIds.split(",").map((rawId) => {
      const id = Number(rawId);

      return executionsApi.stream(
        id,
        (snapshot) => setLive((previous) => ({ ...previous, [id]: snapshot })),
        () =>
          setLive((previous) => {
            const next = { ...previous };
            delete next[id];
            return next;
          })
      );
    });

    return () => stops.forEach((stop) => stop());
  }, [activeIds]);

  const rows = executions.map((execution) => live[execution.id] ?? execution);

  return (
    <div>
      <Masthead
        title="Exécutions"
        description="Chaque ligne est un run terminé ou en cours. Le filet de gauche donne l&apos;état ; le workflow garde la version qui a produit le run."
        meta={
          <>
            <MetaItem label="total" value={data ? data.total : "—"} />
            <MetaItem
              label="page"
              value={data ? `${data.current_page} / ${data.last_page}` : "—"}
            />
          </>
        }
      />

      {/* Filters as a ruled index, not a row of boxes */}
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 border-b border-rule px-6 py-3">
        <span className="eyebrow">filtrer</span>
        {EXECUTION_FILTERS.map((value) => (
          <button
            key={value || "all"}
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
            className={
              "font-mono text-[12px] lowercase tracking-[0.02em] transition-colors " +
              (status === value
                ? "border-b-2 border-signal pb-0.5 text-paper"
                : "pb-0.5 text-muted hover:text-paper")
            }
          >
            {value === "" ? "toutes" : value.replace(/_/g, " ")}
          </button>
        ))}
        {/* The count sits with the filter it belongs to: what you are looking at,
            not a headline. */}
        {data && (
          <span className="ml-auto font-mono text-[12px] text-faint">
            {data.total} exécution(s)
          </span>
        )}
      </div>

      {/* An API failure is not an empty workspace: without this branch the
          page told a broken API apart from "no runs yet" by showing the same
          empty state (#92). */}
      {isError ? (
        <div className="px-6 py-10">
          <div className="rounded-none border border-brick/40 bg-brick/10 p-3 text-sm text-brick">
            Impossible de charger les exécutions.
          </div>
        </div>
      ) : isLoading ? (
        <p className="px-6 py-10 text-[13px] text-faint">Lecture…</p>
      ) : executions.length === 0 ? (
        <div className="px-6 py-16">
          <p className="font-display text-[22px] text-paper">Aucune exécution</p>
          <p className="mt-2 max-w-md text-[13px] text-muted">
            Lancez un workflow pour voir apparaître une ligne ici — c&apos;est le seul
            endroit où l&apos;état d&apos;un run est écrit.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
        <table className="ledger">
          <thead>
            <tr>
              <th className="w-20">#</th>
              <th>workflow</th>
              <th className="w-44">statut</th>
              <th className="w-28">déclencheur</th>
              <th className="w-24 text-right">durée</th>
              <th className="w-40 text-right">date</th>
              <th className="w-36 text-right">actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((execution) => (
              <Fragment key={execution.id}>
              <tr
                className={
                  "border-l-2 " +
                  (STATUS_BAR[execution.status] ?? "border-l-rule") +
                  (execution.status === "failed"
                    ? " is-failed"
                    : execution.status === "completed"
                      ? " is-success"
                      : "")
                }
              >
                <td className="font-mono text-[12px] tabular-nums text-faint">
                  <Link href={`/dashboard/executions/${execution.id}`} className="hover:text-paper">
                    {execution.id}
                  </Link>
                </td>
                <td className="max-w-[24rem] truncate">
                  <Link
                    href={`/dashboard/workflows/${execution.workflow_id}`}
                    className="text-paper hover:text-signal-text"
                  >
                    {execution.workflow?.name || `Workflow #${execution.workflow_id}`}
                  </Link>
                  {execution.error_message && (
                    <p
                      className="mt-0.5 max-w-[26rem] truncate text-[12px] text-brick"
                      title={execution.error_message}
                    >
                      {execution.error_message}
                    </p>
                  )}
                </td>
                <td>
                  <ExecutionStatus status={execution.status} />
                </td>
                <td className="font-mono text-[12px] lowercase text-muted">
                  {execution.triggered_by}
                </td>
                <td className="text-right font-mono text-[12px] tabular-nums text-muted">
                  {formatDuration(execution.duration_ms)}
                </td>
                <td className="text-right font-mono text-[12px] text-faint">
                  {new Date(execution.created_at).toLocaleString("fr-FR", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td>
                  <div className="flex justify-end gap-3">
                    <button
                      className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted hover:text-paper"
                      onClick={() => setOpenId(openId === execution.id ? null : execution.id)}
                      aria-expanded={openId === execution.id}
                      title="Voir le détail de ce run"
                    >
                      <ChevronDown
                        className={
                          "mr-1 inline h-3 w-3 align-[-2px] transition-transform " +
                          (openId === execution.id ? "rotate-180" : "")
                        }
                      />
                      détail
                    </button>
                    {isFinished(execution) && (
                      <button
                        className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted hover:text-paper disabled:opacity-40"
                        disabled={retry.isPending}
                        onClick={() => retry.mutate(execution.id)}
                        title="Rejouer cette exécution"
                      >
                        <RotateCcw className="mr-1 inline h-3 w-3 align-[-2px]" />
                        rejouer
                      </button>
                    )}
                    {["pending", "running", "paused"].includes(execution.status) && (
                      <button
                        className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted hover:text-brick disabled:opacity-40"
                        disabled={cancel.isPending}
                        onClick={() => cancel.mutate(execution.id)}
                        title="Annuler cette exécution"
                      >
                        <XCircle className="mr-1 inline h-3 w-3 align-[-2px]" />
                        annuler
                      </button>
                    )}
                  </div>
                </td>
              </tr>
              {openId === execution.id && (
                <tr>
                  <td colSpan={7} className="p-0">
                    <ExecutionDetail id={execution.id} />
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {/* A pager with two dead buttons above an empty table is noise: #11 asked
          for no pager at zero results, so the count line carries the state. */}
      {data && data.total > 0 && (
        <div className="flex items-center justify-end gap-4 border-t border-rule px-6 py-3">
          <span className="font-mono text-[12px] text-faint">
            page {data.current_page} / {data.last_page}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            disabled={data.current_page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            précédent
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            disabled={data.current_page >= data.last_page}
            onClick={() => setPage((p) => p + 1)}
          >
            suivant
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The failure, in place.
 *
 * Clicking a row used to mean "go and find out somewhere else". The row now
 * opens: the run's own error first, then each step that failed with the message
 * it failed with — on the dark, so a stack trace stays readable instead of
 * turning into red text on red.
 */
function ExecutionDetail({ id }: { id: number }) {
  const { data, isLoading } = useQuery({
    queryKey: ["execution", "detail", id],
    queryFn: () => executionsApi.get(id).then((res) => res.data),
  });

  const failedSteps = (data?.step_results ?? []).filter(
    (step) => step.error_message || step.status === "failed"
  );

  return (
    <div className="border-l-2 border-brick bg-[#150a0d] px-4 py-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-brick">
        ce qui a échoué
      </p>

      {isLoading ? (
        <p className="mt-2 text-[13px] text-muted">Lecture du run…</p>
      ) : (
        <>
          <p className="mt-2 whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-paper">
            {data?.error_message ?? "Aucune erreur enregistrée pour ce run."}
          </p>

          {failedSteps.length > 0 && (
            <ul className="mt-3 space-y-2">
              {failedSteps.map((step) => (
                <li
                  key={step.id}
                  className="border border-brick/35 bg-black/40 px-3 py-2"
                >
                  <p className="text-[12px] text-paper">
                    {step.step?.label ?? `étape #${step.step_id}`}
                    {step.step?.step_type ? (
                      <span className="ml-2 font-mono text-[11px] text-faint">
                        {step.step.step_type}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-brick">
                    {step.error_message ?? "échec sans message"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Link
        href={`/dashboard/executions/${id}`}
        className="mt-3 inline-block font-mono text-[11px] uppercase tracking-[0.1em] text-signal-text underline decoration-signal/50 underline-offset-4"
      >
        ouvrir l&apos;exécution complète
      </Link>
    </div>
  );
}
