"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { executionsApi } from "@/lib/api";
import { EXECUTION_FILTERS, STATUS_LABELS } from "@/lib/status-styles";
import { ExecutionStatus } from "@/components/execution-status";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import { formatDateTime, formatDuration } from "@/lib/format";
import type { Execution } from "@/types";

const TRIGGER_LABELS: Record<string, string> = {
  manual: "manuel",
  schedule: "planifié",
  webhook: "webhook",
  sub_workflow: "sous-workflow",
  assistant: "assistant",
};

function isFinished(execution: Execution): boolean {
  return ["completed", "completed_with_errors", "failed", "cancelled"].includes(
    execution.status
  );
}

export default function ExecutionsPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<number | null>(null);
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

  const [live, setLive] = useState<Record<number, Execution>>({});
  const activeIds = executions
    .filter((execution) =>
      ["pending", "running", "paused"].includes(execution.status)
    )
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
        description="Historique des runs avec le statut, le déclencheur et la durée. Cliquez sur une ligne pour inspecter les détails."
        meta={
          <>
            <MetaItem label="Total" value={data ? data.total : "—"} />
            <MetaItem
              label="Page"
              value={data ? `${data.current_page} / ${data.last_page}` : "—"}
            />
          </>
        }
      />

      {/* Filter bar in French */}
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-6 py-3">
        <span className="eyebrow mr-2">Statut</span>
        {EXECUTION_FILTERS.map((value) => {
          const active = status === value;
          const label = value === "" ? "toutes" : (STATUS_LABELS[value] ?? value);
          return (
            <button
              key={value || "all"}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
              className={
                "rounded-[var(--radius)] border px-2.5 py-1 font-mono text-[12px] transition-colors " +
                (active
                  ? "border-rule-strong bg-raised text-paper"
                  : "border-transparent text-muted hover:bg-raised/60 hover:text-paper")
              }
            >
              {label}
            </button>
          );
        })}
        {data && (
          <span className="numeral ml-auto text-[12px] text-faint">
            {data.total} exécution(s)
          </span>
        )}
      </div>

      {isError ? (
        <div className="px-6 py-10">
          <div className="rounded-[var(--radius)] border border-brick/40 bg-brick/10 p-4 text-[13px] text-brick">
            Impossible de charger les exécutions.
          </div>
        </div>
      ) : isLoading ? (
        <p className="px-6 py-10 text-[13px] text-faint">Chargement…</p>
      ) : executions.length === 0 ? (
        <div className="px-6 py-16">
          <p className="text-[18px] font-semibold text-paper">Aucune exécution</p>
          <p className="mt-1.5 max-w-md text-[13px] text-muted">
            Lancez un workflow pour voir apparaître les exécutions et leurs logs ici.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="ledger">
            <thead>
              <tr>
                <th className="w-20">#</th>
                <th>Workflow</th>
                <th className="w-48">Statut</th>
                <th className="w-32">Déclencheur</th>
                <th className="w-28 text-right">Durée</th>
                <th className="w-44 text-right">Date</th>
                <th className="w-40 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((execution) => {
                const isOpen = expandedId === execution.id;
                const hasError =
                  execution.status === "failed" ||
                  execution.status === "completed_with_errors" ||
                  Boolean(execution.error_message);
                const rowState =
                  execution.status === "failed"
                    ? "is-failed"
                    : execution.status === "completed"
                      ? "is-success"
                      : "";

                return (
                  <Fragment key={execution.id}>
                    <tr
                      onClick={() =>
                        setExpandedId(isOpen ? null : execution.id)
                      }
                      className={`cursor-pointer ${rowState}`}
                    >
                      <td className="numeral text-[12px] text-faint">
                        <span className="inline-flex items-center gap-1.5">
                          <ChevronRight
                            className={`h-3.5 w-3.5 transition-transform ${
                              isOpen ? "rotate-90 text-paper" : "text-faint"
                            }`}
                          />
                          #{execution.id}
                        </span>
                      </td>
                      <td className="max-w-[24rem] truncate">
                        <Link
                          href={`/dashboard/workflows/${execution.workflow_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-paper hover:text-signal-text"
                        >
                          {execution.workflow?.name ||
                            `Workflow #${execution.workflow_id}`}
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
                      <td className="font-mono text-[12px] text-muted">
                        {TRIGGER_LABELS[execution.triggered_by] ??
                          execution.triggered_by}
                      </td>
                      <td className="numeral text-right text-[12px] text-muted">
                        {formatDuration(execution.duration_ms)}
                      </td>
                      <td className="numeral text-right text-[12px] text-faint">
                        {formatDateTime(execution.created_at)}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-2">
                          {isFinished(execution) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={retry.isPending}
                              onClick={() => retry.mutate(execution.id)}
                              title="Rejouer cette exécution"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Rejouer
                            </Button>
                          )}
                          {["pending", "running", "paused"].includes(
                            execution.status
                          ) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="hover:text-brick"
                              disabled={cancel.isPending}
                              onClick={() => cancel.mutate(execution.id)}
                              title="Annuler cette exécution"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Annuler
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-surface hover:bg-surface">
                        <td colSpan={7} className="p-0">
                          <div
                            className={`flex flex-wrap items-center justify-between gap-4 border-l-2 px-8 py-4 ${
                              hasError
                                ? "border-l-brick bg-brick/5"
                                : "border-l-signal-text bg-raised/40"
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <p
                                className={`eyebrow ${
                                  hasError ? "text-brick" : "text-muted"
                                }`}
                              >
                                {hasError
                                  ? "Détail de l'erreur"
                                  : "Résumé de l'exécution"}
                              </p>
                              <p className="text-[13px] text-paper">
                                {execution.error_message
                                  ? execution.error_message
                                  : hasError
                                    ? "Une ou plusieurs étapes ont rencontré une erreur pendant le run."
                                    : `Statut actuel : ${
                                        STATUS_LABELS[execution.status] ??
                                        execution.status
                                      }. Déclencheur : ${
                                        TRIGGER_LABELS[
                                          execution.triggered_by
                                        ] ?? execution.triggered_by
                                      }.`}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <Link
                                href={`/dashboard/workflows/${execution.workflow_id}`}
                                className="inline-flex h-8 items-center rounded-[var(--radius)] border border-rule-strong px-3 text-[12px] font-medium text-paper transition-colors hover:bg-raised"
                              >
                                Ouvrir dans l&apos;atelier
                              </Link>
                              <Link
                                href={`/dashboard/executions/${execution.id}`}
                                className="inline-flex h-8 items-center rounded-[var(--radius)] bg-signal px-3 text-[12px] font-medium text-signal-ink transition-colors hover:bg-white/90"
                              >
                                Voir le journal complet
                              </Link>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > 0 && (
        <div className="flex items-center justify-end gap-3 border-t border-rule px-6 py-3">
          <span className="numeral text-[12px] text-faint">
            Page {data.current_page} / {data.last_page}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={data.current_page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Précédent
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={data.current_page >= data.last_page}
            onClick={() => setPage((p) => p + 1)}
          >
            Suivant
          </Button>
        </div>
      )}
    </div>
  );
}
