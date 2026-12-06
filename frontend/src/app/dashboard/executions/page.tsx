"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { executionsApi } from "@/lib/api";
import { EXECUTION_FILTERS, STATUS_LABELS } from "@/lib/status-styles";
import { ExecutionStatus } from "@/components/execution-status";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import { formatAgo, formatDateTime, formatDuration } from "@/lib/format";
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
  const [selectedId, setSelectedId] = useState<number | null>(null);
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

  // Unfiltered recent batch for live KPI strip and filter counts
  const { data: statsData } = useQuery({
    queryKey: ["executions", "summary-strip"],
    queryFn: () => executionsApi.all({ per_page: "100" }),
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
  const activeSelectedId = selectedId ?? rows[0]?.id ?? null;

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ["execution-detail", activeSelectedId],
    queryFn: () => executionsApi.get(activeSelectedId!),
    enabled: activeSelectedId !== null,
  });

  const selectedRun =
    detailData?.data ??
    rows.find((r) => r.id === activeSelectedId) ??
    null;

  // Compute KPI strip figures
  const allRecent = statsData?.data ?? [];
  const totalCount = statsData?.total ?? data?.total ?? 0;
  const countsByStatus: Record<string, number> = {};
  for (const run of allRecent) {
    countsByStatus[run.status] = (countsByStatus[run.status] ?? 0) + 1;
  }
  const finished = allRecent.filter((r) =>
    ["completed", "completed_with_errors", "failed"].includes(r.status)
  );
  const failedCount =
    (countsByStatus.failed ?? 0) + (countsByStatus.completed_with_errors ?? 0);
  const failRate = finished.length
    ? ((failedCount / finished.length) * 100).toFixed(1).replace(".", ",")
    : "0";
  const durations = allRecent
    .map((r) => r.duration_ms)
    .filter((v): v is number => typeof v === "number")
    .sort((a, b) => a - b);
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : null;
  const slowest = durations.length ? durations[durations.length - 1] : null;
  const latest = allRecent[0];

  return (
    <div className="pb-12">
      <Masthead
        index="03 — journal"
        title="Exécu"
        accent="tions"
        description="Filtrer est un geste de premier plan ; cliquez sur une ligne pour inspecter ses étapes dans le tiroir à droite."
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

      <div className="space-y-5 px-6 md:px-9">
        {/* 4-stat KPI ribbon */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="panel px-4 py-3.5">
            <p className="eyebrow">Taux d&apos;échec</p>
            <p
              className={`mt-1.5 text-[22px] leading-none ${
                failedCount > 0 ? "num-glow-red" : "num-glow-good"
              }`}
            >
              {failRate} %
            </p>
          </div>
          <div className="panel px-4 py-3.5">
            <p className="eyebrow">Durée médiane</p>
            <p className="num-glow-gold mt-1.5 text-[22px] leading-none">
              {formatDuration(median)}
            </p>
          </div>
          <div className="panel px-4 py-3.5">
            <p className="eyebrow">Plus longue</p>
            <p
              className={`mt-1.5 text-[22px] leading-none ${
                slowest && slowest >= 10_000
                  ? "num-glow-red"
                  : "numeral font-bold text-paper"
              }`}
            >
              {formatDuration(slowest)}
            </p>
          </div>
          <div className="panel px-4 py-3.5">
            <p className="eyebrow">Dernière</p>
            <p className="numeral mt-1.5 text-[20px] font-bold leading-none text-paper">
              {latest ? formatAgo(latest.created_at) : "—"}
            </p>
          </div>
        </section>

        {/* Segmented filter pills with counts in French */}
        <div className="flex flex-wrap items-center gap-1.5">
          {EXECUTION_FILTERS.map((value) => {
            const active = status === value;
            const label = value === "" ? "toutes" : (STATUS_LABELS[value] ?? value);
            const count =
              value === "" ? totalCount : (countsByStatus[value] ?? 0);
            return (
              <button
                key={value || "all"}
                onClick={() => {
                  setStatus(value);
                  setPage(1);
                }}
                className={
                  "flex items-center gap-2 rounded-[var(--radius)] border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors " +
                  (active
                    ? "border-signal bg-signal/10 text-signal"
                    : "border-rule-strong bg-surface/90 text-muted hover:border-signal/40 hover:text-paper")
                }
              >
                <b className={active ? "text-signal" : "text-paper"}>{count}</b>
                {label}
              </button>
            );
          })}
        </div>

        {isError ? (
          <div className="panel border-brick/50 bg-brick/10 p-4 text-[13px] text-brick">
            Impossible de charger les exécutions.
          </div>
        ) : isLoading ? (
          <p className="py-10 font-mono text-[12px] text-faint">Chargement…</p>
        ) : rows.length === 0 ? (
          <div className="panel p-12 text-center">
            <p className="text-[17px] font-bold uppercase text-paper">
              Aucune exécution
            </p>
            <p className="mt-1.5 text-[13px] text-muted">
              Lancez un workflow pour voir apparaître les exécutions et leurs étapes ici.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[1fr_390px]">
            {/* Left: boxed rows */}
            <div className="overflow-x-auto">
              <table className="ledger">
                <thead>
                  <tr>
                    <th className="w-24">Exécution</th>
                    <th>Workflow</th>
                    <th className="w-28">Source</th>
                    <th className="w-40">Statut</th>
                    <th className="w-28 text-right">Durée</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((execution) => {
                    const isSelected = activeSelectedId === execution.id;
                    const isBad =
                      execution.status === "failed" ||
                      execution.status === "completed_with_errors";
                    const rowClass = [
                      isBad
                        ? "is-failed"
                        : execution.status === "completed"
                          ? "is-success"
                          : "",
                      isSelected ? "is-selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <tr
                        key={execution.id}
                        onClick={() => setSelectedId(execution.id)}
                        className={`cursor-pointer ${rowClass}`}
                      >
                        <td>
                          <span
                            className={
                              isBad
                                ? "num-glow-red text-[14px]"
                                : "num-glow-gold text-[14px]"
                            }
                          >
                            #{execution.id}
                          </span>
                        </td>
                        <td className="max-w-[20rem] truncate">
                          <p className="truncate font-medium text-paper">
                            {execution.workflow?.name ||
                              `Workflow #${execution.workflow_id}`}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-faint">
                            {formatDateTime(execution.created_at)}
                          </p>
                        </td>
                        <td className="font-mono text-[11.5px] text-muted">
                          {TRIGGER_LABELS[execution.triggered_by] ??
                            execution.triggered_by}
                        </td>
                        <td>
                          <ExecutionStatus status={execution.status} />
                        </td>
                        <td className="text-right">
                          <span
                            className={
                              isBad ||
                              (execution.duration_ms &&
                                execution.duration_ms >= 10_000)
                                ? "num-glow-red text-[14px]"
                                : "num-glow-gold text-[14px]"
                            }
                          >
                            {formatDuration(execution.duration_ms)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {data && data.total > 0 && (
                <div className="mt-4 flex items-center justify-end gap-3">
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

            {/* Right: sticky step-by-step inspector drawer */}
            {selectedRun && (
              <aside className="panel sticky top-6 overflow-hidden">
                <header className="border-b border-rule-strong px-5 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="truncate text-[16px] font-bold text-paper">
                      <span
                        className={
                          selectedRun.status === "failed"
                            ? "num-glow-red mr-2"
                            : "num-glow-gold mr-2"
                        }
                      >
                        #{selectedRun.id}
                      </span>
                      {selectedRun.workflow?.name ??
                        `Workflow #${selectedRun.workflow_id}`}
                    </h2>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-faint">
                    {formatDateTime(selectedRun.created_at)} ·{" "}
                    {TRIGGER_LABELS[selectedRun.triggered_by] ??
                      selectedRun.triggered_by}{" "}
                    · {formatDuration(selectedRun.duration_ms)}
                  </p>
                </header>

                <div className="divide-y divide-rule">
                  {detailLoading && !selectedRun.step_results ? (
                    <div className="flex items-center gap-2 px-5 py-6 font-mono text-[12px] text-faint">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-signal" />
                      Chargement des étapes…
                    </div>
                  ) : selectedRun.step_results &&
                    selectedRun.step_results.length > 0 ? (
                    selectedRun.step_results.map((sr) => {
                      const stepFailed = sr.status === "failed";
                      const stepOk = sr.status === "completed";
                      return (
                        <div
                          key={sr.id}
                          className={`grid grid-cols-[14px_1fr_auto] items-start gap-3 px-5 py-3.5 ${
                            stepFailed ? "bg-brick/8" : ""
                          }`}
                        >
                          <span
                            className={`mt-1.5 h-2 w-2 rounded-[1px] ${
                              stepFailed
                                ? "bg-brick shadow-[0_0_10px_rgba(255,39,64,0.85)]"
                                : stepOk
                                  ? "bg-good"
                                  : "bg-signal"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-paper">
                              {sr.step?.label || `Étape #${sr.step_id}`}
                            </p>
                            <p className="font-mono text-[10.5px] text-faint">
                              {sr.step?.step_type ?? sr.status}
                            </p>
                            {sr.error_message && (
                              <p className="mt-2 rounded-[var(--radius)] border border-brick/40 bg-brick/10 p-2 font-mono text-[11px] leading-relaxed text-brick">
                                {sr.error_message}
                              </p>
                            )}
                          </div>
                          <span className="numeral text-[11.5px] text-muted">
                            {formatDuration(
                              sr.started_at && sr.completed_at
                                ? Math.max(
                                    0,
                                    new Date(sr.completed_at).getTime() -
                                      new Date(sr.started_at).getTime()
                                  )
                                : null
                            )}
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <div className="px-5 py-5">
                      <ExecutionStatus status={selectedRun.status} />
                      {selectedRun.error_message ? (
                        <p className="mt-3 rounded-[var(--radius)] border border-brick/40 bg-brick/10 p-3 font-mono text-[11.5px] text-brick">
                          {selectedRun.error_message}
                        </p>
                      ) : (
                        <p className="mt-2 text-[12.5px] text-muted">
                          Aucune étape détaillée enregistrée pour ce run.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-rule-strong bg-inset/70 px-5 py-3.5">
                  <Link href={`/dashboard/workflows/${selectedRun.workflow_id}`}>
                    <Button variant="outline" size="sm">
                      Ouvrir dans l&apos;atelier
                    </Button>
                  </Link>
                  <Link href={`/dashboard/executions/${selectedRun.id}`}>
                    <Button size="sm">Journal complet</Button>
                  </Link>
                  {isFinished(selectedRun) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={retry.isPending}
                      onClick={() => retry.mutate(selectedRun.id)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Rejouer
                    </Button>
                  )}
                  {["pending", "running", "paused"].includes(
                    selectedRun.status
                  ) && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={cancel.isPending}
                      onClick={() => cancel.mutate(selectedRun.id)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Annuler
                    </Button>
                  )}
                </div>
              </aside>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
