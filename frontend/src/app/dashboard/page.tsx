"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, ArrowUpRight } from "lucide-react";
import { executionsApi, workflowsApi } from "@/lib/api";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import { ExecutionStatus } from "@/components/execution-status";
import { WorkflowMiniGraph } from "@/components/workflow/WorkflowMiniGraph";
import { Button } from "@/components/ui/button";
import { formatAgo, formatDuration, formatTime } from "@/lib/format";

const WORKFLOW_STATUS_LABELS: Record<string, string> = {
  draft: "brouillon",
  active: "actif",
  paused: "en pause",
  archived: "archivé",
};

export default function DashboardPage() {
  const [quickFilter, setQuickFilter] = useState<"all" | "failed" | "running" | "completed">("all");

  const workflows = useQuery({
    queryKey: ["workflows", "dashboard"],
    queryFn: () => workflowsApi.list(),
  });

  const executions = useQuery({
    queryKey: ["executions", "dashboard"],
    queryFn: () => executionsApi.all({ per_page: "100" }),
  });

  const workflowList = workflows.data?.data ?? [];
  const runs = executions.data?.data ?? [];
  const total = executions.data?.total ?? 0;

  const failedRuns = runs.filter(
    (run) => run.status === "failed" || run.status === "completed_with_errors"
  );
  const runningRuns = runs.filter((run) =>
    ["running", "pending", "paused"].includes(run.status)
  );
  const succeededRuns = runs.filter((run) => run.status === "completed");
  const finished = runs.filter((run) =>
    ["completed", "completed_with_errors", "failed"].includes(run.status)
  );

  const failRate = finished.length
    ? ((failedRuns.length / finished.length) * 100).toFixed(1).replace(".", ",")
    : null;

  const durations = runs
    .map((run) => run.duration_ms)
    .filter((value): value is number => typeof value === "number")
    .sort((a, b) => a - b);
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : null;
  const slowest = durations.length ? durations[durations.length - 1] : null;

  // Count runs per workflow for tile counters
  const runsByWorkflow = new Map<number, { count: number; hasFailure: boolean }>();
  for (const run of runs) {
    const entry = runsByWorkflow.get(run.workflow_id) ?? { count: 0, hasFailure: false };
    entry.count += 1;
    if (run.status === "failed" || run.status === "completed_with_errors") {
      entry.hasFailure = true;
    }
    runsByWorkflow.set(run.workflow_id, entry);
  }

  const visibleRuns = runs
    .filter((run) => {
      if (quickFilter === "failed") {
        return run.status === "failed" || run.status === "completed_with_errors";
      }
      if (quickFilter === "running") {
        return ["running", "pending", "paused"].includes(run.status);
      }
      if (quickFilter === "completed") {
        return run.status === "completed";
      }
      return true;
    })
    .slice(0, 10);

  return (
    <div className="pb-12">
      <Masthead
        index="01 — moteur"
        title="Tableau de"
        accent="bord"
        description="État temps réel de l'instance : vos workflows actifs et les dernières exécutions."
        meta={
          <div className="flex flex-wrap items-end gap-6">
            <MetaItem label="Workflows" value={workflowList.length} />
            <MetaItem label="Exécutions" value={total} />
            <MetaItem label="Lu à" value={formatTime(new Date().toISOString())} />
            <Link href="/dashboard/workflows">
              <Button>
                <Plus className="h-3.5 w-3.5" />
                Nouveau workflow
              </Button>
            </Link>
          </div>
        }
      />

      <div className="space-y-8 px-6 md:px-9">
        {/* 4 sculpted telemetry monoliths */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="panel border-t-2 border-t-signal/70 px-5 py-4">
            <p className="eyebrow">Workflows</p>
            <p className="num-glow-gold mt-2 text-[28px] leading-none">
              {workflowList.length}
            </p>
            <p className="mt-2 font-mono text-[11px] text-faint">
              {workflowList.filter((w) => w.status === "active").length} actif(s) dans cet espace
            </p>
          </div>

          <div className="panel border-t-2 border-t-rule-strong px-5 py-4">
            <p className="eyebrow">Taux d&apos;échec</p>
            <p
              className={`mt-2 text-[28px] leading-none ${
                failedRuns.length > 0 ? "num-glow-red" : "num-glow-good"
              }`}
            >
              {failRate !== null ? `${failRate} %` : "0 %"}
            </p>
            <p className="mt-2 font-mono text-[11px] text-faint">
              {failedRuns.length} échec(s) sur {finished.length} terminé(s)
            </p>
          </div>

          <div className="panel border-t-2 border-t-rule-strong px-5 py-4">
            <p className="eyebrow">Durée médiane</p>
            <p className="num-glow-gold mt-2 text-[28px] leading-none">
              {formatDuration(median)}
            </p>
            <p className="mt-2 font-mono text-[11px] text-faint">
              {durations.length} run(s) mesuré(s)
            </p>
          </div>

          <div className="panel border-t-2 border-t-rule-strong px-5 py-4">
            <p className="eyebrow">Plus longue</p>
            <p
              className={`mt-2 text-[28px] leading-none ${
                slowest && slowest >= 10_000 ? "num-glow-red" : "numeral font-bold text-paper"
              }`}
            >
              {formatDuration(slowest)}
            </p>
            <p className="mt-2 font-mono text-[11px] text-faint">
              {runs[0] ? `dernier run ${formatAgo(runs[0].created_at)}` : "aucun run"}
            </p>
          </div>
        </section>

        {/* Workflow blueprint tiles preview */}
        {workflowList.length > 0 && (
          <section>
            <div className="mb-3 flex items-end justify-between gap-4">
              <div>
                <p className="kicker-gold">Atelier</p>
                <h2 className="mt-1 text-[20px] font-bold uppercase tracking-tight text-paper">
                  Vos <span className="text-signal">workflows</span>
                </h2>
              </div>
              <Link href="/dashboard/workflows">
                <Button variant="outline" size="sm">
                  Tous les workflows
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              {workflowList.slice(0, 4).map((wf) => {
                const stats = runsByWorkflow.get(wf.id) ?? { count: 0, hasFailure: false };
                return (
                  <Link
                    key={wf.id}
                    href={`/dashboard/workflows/${wf.id}`}
                    className="wf-tile flex min-h-[168px] flex-col p-4"
                  >
                    <p className="font-mono text-[10px] tracking-[0.18em] text-faint">
                      #{wf.id} · {WORKFLOW_STATUS_LABELS[wf.status] ?? wf.status}
                    </p>
                    <h3 className="mt-1.5 truncate text-[16px] font-bold text-paper">
                      {wf.name}
                    </h3>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                      {wf.description || `modifié ${formatAgo(wf.updated_at)}`}
                    </p>

                    <WorkflowMiniGraph seed={wf.id} failed={stats.hasFailure} />

                    <div className="mt-auto flex items-center justify-between pt-1">
                      <span
                        className={`stamp ${
                          stats.hasFailure
                            ? "text-brick"
                            : wf.status === "active"
                              ? "text-good"
                              : "text-faint"
                        }`}
                      >
                        {stats.hasFailure
                          ? "échec récent"
                          : (WORKFLOW_STATUS_LABELS[wf.status] ?? wf.status)}
                      </span>
                      <span
                        className={`text-[15px] ${
                          stats.hasFailure
                            ? "num-glow-red"
                            : stats.count > 0
                              ? "num-glow-gold"
                              : "numeral text-faint"
                        }`}
                      >
                        {stats.count}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Boxed executions ledger */}
        <section>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="kicker-gold">Dernières exécutions</p>
              <h2 className="mt-1 text-[20px] font-bold uppercase tracking-tight text-paper">
                Là où ça <span className="text-signal">coince</span>
              </h2>
            </div>
            <Link href="/dashboard/executions">
              <Button variant="outline" size="sm">
                Tout voir
              </Button>
            </Link>
          </div>

          <div className="mb-3 flex flex-wrap gap-1.5">
            {(
              [
                ["all", "toutes", runs.length],
                ["failed", "échouées", failedRuns.length],
                ["running", "en cours", runningRuns.length],
                ["completed", "réussies", succeededRuns.length],
              ] as const
            ).map(([key, label, count]) => {
              const active = quickFilter === key;
              return (
                <button
                  key={key}
                  onClick={() => setQuickFilter(key)}
                  className={`flex items-center gap-2 rounded-[var(--radius)] border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors ${
                    active
                      ? "border-signal bg-signal/10 text-signal"
                      : "border-rule-strong bg-surface/90 text-muted hover:border-signal/40 hover:text-paper"
                  }`}
                >
                  <b className={active ? "text-signal" : "text-paper"}>{count}</b>
                  {label}
                </button>
              );
            })}
          </div>

          <div className="overflow-x-auto">
            <table className="ledger">
              <thead>
                <tr>
                  <th className="w-24">Exécution</th>
                  <th>Workflow</th>
                  <th>Statut</th>
                  <th className="w-36 text-right">Quand</th>
                  <th className="w-32 text-right">Durée</th>
                </tr>
              </thead>
              <tbody>
                {visibleRuns.map((run) => {
                  const isBad =
                    run.status === "failed" ||
                    run.status === "completed_with_errors";
                  const rowClass = isBad
                    ? "is-failed"
                    : run.status === "completed"
                      ? "is-success"
                      : "";
                  return (
                    <tr key={run.id} className={rowClass}>
                      <td>
                        <Link
                          href={`/dashboard/executions/${run.id}`}
                          className={
                            isBad
                              ? "num-glow-red text-[14px]"
                              : "num-glow-gold text-[14px]"
                          }
                        >
                          #{run.id}
                        </Link>
                      </td>
                      <td className="max-w-[24rem] truncate font-medium text-paper">
                        <Link
                          href={`/dashboard/executions/${run.id}`}
                          className="hover:text-signal"
                        >
                          {run.workflow?.name ?? `Workflow #${run.workflow_id}`}
                        </Link>
                        {run.error_message && (
                          <p className="mt-0.5 truncate font-mono text-[11.5px] text-brick">
                            {run.error_message}
                          </p>
                        )}
                      </td>
                      <td>
                        <ExecutionStatus status={run.status} />
                      </td>
                      <td className="numeral text-right text-[12px] text-faint">
                        {formatAgo(run.started_at ?? run.created_at)}
                      </td>
                      <td className="text-right">
                        <span
                          className={
                            isBad || (run.duration_ms && run.duration_ms >= 10_000)
                              ? "num-glow-red text-[14px]"
                              : "num-glow-gold text-[14px]"
                          }
                        >
                          {formatDuration(run.duration_ms)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {!visibleRuns.length && (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-12 text-center font-mono text-[12px] text-faint"
                    >
                      {executions.isLoading
                        ? "Chargement des exécutions…"
                        : "Aucune exécution ne correspond à ce filtre."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
