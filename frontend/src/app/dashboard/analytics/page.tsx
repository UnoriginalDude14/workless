"use client";

import { useState } from "react";
import { Masthead } from "@/components/shell/masthead";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { analyticsApi } from "@/lib/api";
import { formatDuration } from "@/lib/format";

const WINDOWS = [7, 14, 30];

interface TooltipEntry {
  name?: string | number;
  value?: string | number;
  color?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
}

function ChartTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="panel border-signal/40 px-3.5 py-2.5 text-[12.5px]">
      <p className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-muted">
        {label}
      </p>
      {payload.map((entry, index) => (
        <p
          key={index}
          className="numeral flex items-center gap-2 text-[12px]"
          style={{ color: entry.color }}
        >
          <span>{entry.name} :</span>
          <span className="font-bold">{entry.value}</span>
        </p>
      ))}
    </div>
  );
}

export default function AnalyticsPage() {
  const [days, setDays] = useState(14);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["analytics", days],
    queryFn: () => analyticsApi.summary(days),
  });

  const summary = data?.data;
  const totals = summary?.totals;

  const chartData = (summary?.daily ?? []).map((point) => ({
    day: new Date(`${point.date}T00:00:00`).toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
    }),
    Réussies: point.succeeded,
    Échouées: point.failed,
  }));

  const hasData = (totals?.executions ?? 0) > 0;
  const maxWorkflowRuns = Math.max(
    1,
    ...(summary?.workflows ?? []).map((w) => w.executions)
  );

  return (
    <div className="pb-12">
      <Masthead
        index="09 — système"
        title="Analy"
        accent="tics"
        description={`Mesures réelles du workspace sur les ${days} derniers jours.`}
        meta={
          <div className="flex items-center gap-1 rounded-[var(--radius)] border border-rule-strong bg-surface/90 p-0.5">
            {WINDOWS.map((value) => (
              <button
                key={value}
                onClick={() => setDays(value)}
                className={`rounded-[2px] px-3 py-1 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                  days === value
                    ? "bg-signal font-bold text-signal-ink"
                    : "text-muted hover:text-paper"
                }`}
              >
                {value} j
              </button>
            ))}
          </div>
        }
      />

      <div className="space-y-6 px-6 md:px-9">
        {isError ? (
          <div className="panel border-brick/50 bg-brick/10 p-4 text-[13px] text-brick">
            Impossible de charger les statistiques.
          </div>
        ) : isLoading || !summary || !totals ? (
          <div className="py-12 font-mono text-[12px] text-faint">Chargement…</div>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="panel border-t-2 border-t-signal px-5 py-4">
                <p className="eyebrow">Exécutions</p>
                <p className="num-glow-gold mt-2 text-[28px] leading-none">
                  {totals.executions}
                </p>
                <p className="mt-2 font-mono text-[11px] text-faint">
                  {totals.running} en cours
                </p>
              </div>
              <div className="panel px-5 py-4">
                <p className="eyebrow">Taux de succès</p>
                <p className="num-glow-good mt-2 text-[28px] leading-none">
                  {totals.success_rate === null ? "—" : `${totals.success_rate} %`}
                </p>
                <p className="mt-2 font-mono text-[11px] text-faint">
                  {totals.succeeded} réussies
                </p>
              </div>
              <div className="panel px-5 py-4">
                <p className="eyebrow">Durée moyenne</p>
                <p className="num-glow-gold mt-2 text-[28px] leading-none">
                  {formatDuration(totals.avg_duration_ms)}
                </p>
                <p className="mt-2 font-mono text-[11px] text-faint">
                  médiane {formatDuration(totals.median_duration_ms)}
                </p>
              </div>
              <div className="panel px-5 py-4">
                <p className="eyebrow">Échecs</p>
                <p
                  className={`mt-2 text-[28px] leading-none ${
                    totals.failed > 0 ? "num-glow-red" : "numeral font-bold text-paper"
                  }`}
                >
                  {totals.failed}
                </p>
                <p className="mt-2 font-mono text-[11px] text-faint">
                  {totals.active_workflows} / {totals.workflows} workflows actifs
                </p>
              </div>
            </section>

            <div className="panel p-5">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-mono text-[12px] font-bold uppercase tracking-[0.16em] text-paper">
                  Exécutions par jour
                </h2>
                <div className="flex items-center gap-4 font-mono text-[11px] uppercase tracking-wider text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-signal" />
                    Réussies
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-brick" />
                    Échouées
                  </span>
                </div>
              </div>

              {hasData ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} barCategoryGap="24%">
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="day" stroke="#6f6f7e" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#6f6f7e" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,212,0,0.06)" }} />
                      <Bar dataKey="Réussies" stackId="runs" fill="#ffd400" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Échouées" stackId="runs" fill="#ff2740" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-16 text-center font-mono text-[12px] text-faint">
                  Aucune exécution sur les {days} derniers jours.
                </p>
              )}
            </div>

            <div>
              <h2 className="mb-3 font-mono text-[12px] font-bold uppercase tracking-[0.16em] text-paper">
                Workflows les plus exécutés
              </h2>
              {summary.workflows.length === 0 ? (
                <div className="panel p-6 font-mono text-[12px] text-faint">
                  Pas encore de données.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="ledger">
                    <thead>
                      <tr>
                        <th>Workflow</th>
                        <th className="w-48">Volume</th>
                        <th className="w-28 text-right">Exécutions</th>
                        <th className="w-28 text-right">Succès</th>
                        <th className="w-32 text-right">Durée moyenne</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.workflows.map((workflow) => {
                        const pct = Math.max(
                          4,
                          Math.round((workflow.executions / maxWorkflowRuns) * 100)
                        );
                        return (
                          <tr key={workflow.id}>
                            <td className="font-medium text-paper">
                              <Link
                                href={`/dashboard/workflows/${workflow.id}`}
                                className="hover:text-signal"
                              >
                                {workflow.name}
                              </Link>
                            </td>
                            <td>
                              <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-raised">
                                <div
                                  className="h-full bg-signal shadow-[0_0_10px_rgba(255,212,0,0.65)]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="num-glow-gold text-right text-[13px]">
                              {workflow.executions}
                            </td>
                            <td className="numeral text-right text-[12px] text-muted">
                              {workflow.success_rate === null
                                ? "—"
                                : `${workflow.success_rate} %`}
                            </td>
                            <td className="numeral text-right text-[12px] text-muted">
                              {formatDuration(workflow.avg_duration_ms)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
