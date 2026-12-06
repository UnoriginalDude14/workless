"use client";

import { useState } from "react";
import { Masthead } from "@/components/shell/masthead";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Activity, CheckCircle2, Clock, XCircle } from "lucide-react";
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
    <div className="panel px-3.5 py-2.5 text-[13px] shadow-none">
      <p className="mb-1.5 font-mono text-[11px] text-muted">{label}</p>
      {payload.map((entry, index) => (
        <p key={index} className="numeral flex items-center gap-2 text-[12px]" style={{ color: entry.color }}>
          <span>{entry.name} :</span>
          <span className="font-semibold">{entry.value}</span>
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

  const stats = totals
    ? [
        {
          label: "Exécutions",
          value: String(totals.executions),
          detail: `${totals.running} en cours`,
          icon: Activity,
          tone: "text-signal-text",
        },
        {
          label: "Taux de succès",
          value: totals.success_rate === null ? "—" : `${totals.success_rate} %`,
          detail: `${totals.succeeded} réussies`,
          icon: CheckCircle2,
          tone: "text-good",
        },
        {
          label: "Durée moyenne",
          value: formatDuration(totals.avg_duration_ms),
          detail: `médiane ${formatDuration(totals.median_duration_ms)}`,
          icon: Clock,
          tone: "text-[#a78bfa]",
        },
        {
          label: "Échecs",
          value: String(totals.failed),
          detail: `${totals.active_workflows} / ${totals.workflows} workflows actifs`,
          icon: XCircle,
          tone: "text-brick",
        },
      ]
    : [];

  return (
    <div>
      <Masthead
        title="Analytics"
        description={`Exécutions réelles du workspace sur les ${days} derniers jours.`}
        meta={
          <div className="flex items-center gap-1 rounded-[var(--radius)] border border-rule bg-surface p-0.5">
            {WINDOWS.map((value) => (
              <button
                key={value}
                onClick={() => setDays(value)}
                className={`rounded-[4px] px-2.5 py-1 font-mono text-[12px] transition-colors ${
                  days === value
                    ? "bg-raised text-paper"
                    : "text-muted hover:text-paper"
                }`}
              >
                {value} j
              </button>
            ))}
          </div>
        }
      />

      {isError ? (
        <div className="p-6 md:p-8">
          <div className="rounded-[var(--radius)] border border-brick/40 bg-brick/10 p-4 text-[13px] text-brick">
            Impossible de charger les statistiques.
          </div>
        </div>
      ) : isLoading || !summary || !totals ? (
        <div className="px-6 py-12 text-[13px] text-faint">Chargement…</div>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-px border-b border-rule bg-rule sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="bg-ground px-6 py-5">
                <div className="flex items-center gap-2">
                  <stat.icon className={`h-4 w-4 ${stat.tone}`} />
                  <p className="eyebrow">{stat.label}</p>
                </div>
                <p className="numeral mt-2.5 text-[30px] font-semibold leading-none text-paper">
                  {stat.value}
                </p>
                <p className="mt-2 text-[12px] text-faint">{stat.detail}</p>
              </div>
            ))}
          </section>

          <div className="space-y-6 p-6 md:p-8">
            <div className="panel p-5">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-[15px] font-semibold text-paper">
                  Exécutions par jour
                </h2>
                <div className="flex items-center gap-4 font-mono text-[12px] text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-good" />
                    Réussies
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-brick" />
                    Échouées
                  </span>
                </div>
              </div>

              {hasData ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} barCategoryGap="24%">
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                      <Bar dataKey="Réussies" stackId="runs" fill="#34d399" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Échouées" stackId="runs" fill="#f43f5e" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-16 text-center text-[13px] text-faint">
                  Aucune exécution sur les {days} derniers jours.
                </p>
              )}
            </div>

            <div className="panel overflow-hidden">
              <div className="border-b border-rule px-5 py-3.5">
                <h2 className="text-[15px] font-semibold text-paper">
                  Workflows les plus exécutés
                </h2>
              </div>
              {summary.workflows.length === 0 ? (
                <p className="p-6 text-[13px] text-faint">Pas encore de données.</p>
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
                                className="hover:text-signal-text"
                              >
                                {workflow.name}
                              </Link>
                            </td>
                            <td>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
                                <div
                                  className="h-full rounded-full bg-signal-text"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="numeral text-right text-[12px] text-muted">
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
          </div>
        </>
      )}
    </div>
  );
}
