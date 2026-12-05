"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { executionsApi, workflowsApi } from "@/lib/api";
import { MetaItem } from "@/components/shell/masthead";
import { ExecutionStatus } from "@/components/execution-status";
import { formatAgo, formatDuration } from "@/lib/format";

/**
 * The home page answers one question — what is this instance doing — then gets
 * out of the way. The four figures are framed in gold: the frame is the object,
 * not a hairline that dissolves into the wall. Everything below is the ledger
 * of what actually happened; nothing is invented, an empty instance shows zeros.
 */
export default function DashboardPage() {
  const workflows = useQuery({
    queryKey: ["workflows", "dashboard"],
    queryFn: () => workflowsApi.list(),
  });

  const executions = useQuery({
    queryKey: ["executions", "dashboard"],
    queryFn: () => executionsApi.all({ per_page: "100" }),
  });

  const runs = executions.data?.data ?? [];
  const total = executions.data?.total ?? 0;
  const finished = runs.filter((run) =>
    ["completed", "completed_with_errors", "failed"].includes(run.status)
  );
  const succeeded = runs.filter((run) => run.status === "completed").length;
  const successRate = finished.length
    ? `${Math.round((succeeded / finished.length) * 100)} %`
    : "—";

  const durations = runs
    .map((run) => run.duration_ms)
    .filter((value): value is number => typeof value === "number")
    .sort((a, b) => a - b);
  const median = durations.length ? durations[durations.length >> 1] : null;

  const recent = runs.slice(0, 10);

  const figures = [
    {
      label: "workflows",
      value: String(workflows.data?.data?.length ?? "—"),
      note: "définitions dans cet espace",
    },
    {
      label: "exécutions",
      value: String(total),
      note: "depuis l'installation",
    },
    {
      label: "taux de succès",
      value: successRate,
      note: `${finished.length} derniers runs terminés`,
    },
    {
      label: "durée médiane",
      value: formatDuration(median),
      note: `${durations.length} runs mesurés`,
    },
  ];

  return (
    <div className="px-6 py-7 md:px-9">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="font-display text-[38px] leading-none tracking-tight text-signal-text">
            Dashboard
          </h1>
          <p className="mt-3 max-w-[42rem] text-[15px] leading-relaxed text-muted">
            Ce que l&apos;instance a exécuté, et dans quel état elle se trouve maintenant.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3 font-mono text-[12px] text-muted">
          <MetaItem label="workflows" value={workflows.data?.data?.length ?? "—"} />
          <MetaItem label="exécutions" value={total} />
          <MetaItem
            label="lu à"
            value={new Date().toLocaleTimeString("fr-FR", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          />
        </div>
      </header>

      {/* The four figures: framed in gold, centred, read from the doorway. */}
      <section className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {figures.map((stat) => (
          <div
            key={stat.label}
            className="rounded-sm border-2 border-signal/55 bg-[rgba(5,5,6,0.62)] px-5 py-7 text-center"
          >
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-signal-text">
              {stat.label}
            </p>
            <p className="numeral mt-3 text-[46px] leading-none text-paper">{stat.value}</p>
            <p className="mt-3 text-[12px] text-muted">{stat.note}</p>
          </div>
        ))}
      </section>

      {/* The ledger, full width: it is the page's real content. */}
      <section className="mt-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-signal/40 pb-3">
          <h2 className="font-display text-[24px] leading-none tracking-tight text-paper">
            Dernières exécutions
          </h2>
          <Link
            href="/dashboard/executions"
            className="inline-flex items-center gap-1.5 rounded-sm border border-signal/60 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-signal-text transition-colors hover:border-signal hover:bg-signal hover:text-signal-ink"
          >
            tout voir
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="ledger">
            <thead>
              <tr>
                <th className="w-16">#</th>
                <th>workflow</th>
                <th>statut</th>
                <th className="text-right">durée</th>
                <th className="text-right">quand</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((run) => (
                <tr
                  key={run.id}
                  className={
                    run.status === "failed"
                      ? "is-failed"
                      : run.status === "completed"
                        ? "is-success"
                        : undefined
                  }
                >
                  <td className="font-mono text-[12px] tabular-nums text-faint">{run.id}</td>
                  <td className="max-w-[26rem] truncate text-[14px]">
                    <Link
                      href={`/dashboard/executions/${run.id}`}
                      className="hover:text-signal-text"
                    >
                      {run.workflow?.name ?? `workflow #${run.workflow_id}`}
                    </Link>
                  </td>
                  <td>
                    <ExecutionStatus status={run.status} />
                  </td>
                  <td className="text-right font-mono text-[13px] tabular-nums text-muted">
                    {formatDuration(run.duration_ms)}
                  </td>
                  <td className="text-right font-mono text-[12px] text-faint">
                    {formatAgo(run.started_at ?? run.created_at)}
                  </td>
                </tr>
              ))}
              {!recent.length && (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[14px] text-faint">
                    {executions.isLoading
                      ? "Lecture…"
                      : "Aucune exécution. Lancez un workflow pour commencer."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
