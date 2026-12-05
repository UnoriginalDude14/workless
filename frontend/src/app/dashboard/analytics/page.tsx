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
import { Card } from "@/components/ui/card";
import { analyticsApi } from "@/lib/api";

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
    <div className="rounded-none border border-rule-strong bg-surface p-3 text-sm">
      <p className="mb-1 text-muted">{label}</p>
      {payload.map((entry, index) => (
        <p key={index} style={{ color: entry.color }}>
          {entry.name}: {entry.value}
        </p>
      ))}
    </div>
  );
}

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone,
  accent,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Activity;
  tone: string;
  accent: string;
}) {
  return (
    <Card
      className="border-rule border-l-[3px] bg-surface p-4"
      style={{ borderLeftColor: accent }}
    >
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${tone}`} />
        <p className="text-xs uppercase tracking-wider text-faint">{label}</p>
      </div>
      <p className="mt-3 text-3xl font-bold text-paper">{value}</p>
      <p className="mt-1 text-xs text-faint">{detail}</p>
    </Card>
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

  return (
    <div className="p-6 space-y-6">
      <Masthead
        title="Analytics"
        description={`Exécutions réelles du workspace sur ${days} jours — rien n'est estimé.`}
        meta={
          <div className="flex gap-1">
          {WINDOWS.map((value) => (
            <button
              key={value}
              onClick={() => setDays(value)}
              className={`rounded-none border px-2.5 py-1 text-xs ${
                days === value
                  ? "border-rule-strong bg-raised text-paper"
                  : "border-rule text-faint hover:text-paper"
              }`}
            >
              {value} j
            </button>
          ))}
          </div>
        }
      />

      {/* The error branch is exclusive: on a failed query `summary` is also
          undefined, and the old "loading" branch hid the error behind
          "Chargement…" forever (#92). */}
      {isError ? (
        <Card className="border-brick/40 bg-brick/10 p-4 text-sm text-brick">
          Impossible de charger les statistiques.
        </Card>
      ) : isLoading || !summary || !totals ? (
        <div className="p-10 text-center text-sm text-faint">Chargement…</div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Exécutions"
              value={String(totals.executions)}
              detail={`${totals.running} en cours`}
              icon={Activity}
              tone="text-signal-text"
              accent="#ffd400"
            />
            <StatCard
              label="Taux de succès"
              value={totals.success_rate === null ? "—" : `${totals.success_rate} %`}
              detail={`${totals.succeeded} réussies`}
              icon={CheckCircle2}
              tone="text-[#3ddc84]"
              accent="#3ddc84"
            />
            <StatCard
              label="Durée moyenne"
              value={formatDuration(totals.avg_duration_ms)}
              detail={`médiane ${formatDuration(totals.median_duration_ms)}`}
              icon={Clock}
              tone="text-[#a78bfa]"
              accent="#a78bfa"
            />
            <StatCard
              label="Échecs"
              value={String(totals.failed)}
              detail={`${totals.active_workflows}/${totals.workflows} workflows actifs`}
              icon={XCircle}
              tone="text-brick"
              accent="#ff2740"
            />
          </div>

          <Card className="border-rule bg-surface p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium text-paper">Exécutions par jour</h2>
              <div className="flex items-center gap-3 text-xs text-faint">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-[#3ddc84]" /> réussies
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-brick" /> échouées
                </span>
              </div>
            </div>

            {hasData ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} barCategoryGap="20%">
                    <CartesianGrid stroke="#2a2a30" vertical={false} />
                    <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717a" fontSize={11} tickLine={false} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "#27272a" }} />
                    <Bar dataKey="Réussies" stackId="runs" fill="#3ddc84" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="Échouées" stackId="runs" fill="#ff2740" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-16 text-center text-sm text-faint">
                Aucune exécution sur les {days} derniers jours.
              </p>
            )}
          </Card>

          <Card className="border-rule bg-surface">
            <div className="border-b border-rule px-4 py-3">
              <h2 className="text-sm font-medium text-paper">Workflows les plus exécutés</h2>
            </div>
            {summary.workflows.length === 0 ? (
              <p className="p-6 text-sm text-faint">Pas encore de données.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-faint">
                    <th className="px-4 py-2">Workflow</th>
                    <th className="px-4 py-2">Exécutions</th>
                    <th className="px-4 py-2">Succès</th>
                    <th className="px-4 py-2">Durée moyenne</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.workflows.map((workflow) => (
                    <tr key={workflow.id} className="border-t border-rule">
                      <td className="px-4 py-2">
                        <Link
                          href={`/dashboard/workflows/${workflow.id}`}
                          className="text-paper hover:text-signal-text"
                        >
                          {workflow.name}
                        </Link>
                        {/* how much of the busiest workflow this one is */}
                        <div className="mt-1.5 h-[3px] w-full max-w-[16rem] bg-rule">
                          <div
                            className="h-full bg-signal"
                            style={{
                              width: `${Math.max(
                                4,
                                Math.round(
                                  (workflow.executions / Math.max(...summary.workflows.map((w) => w.executions), 1)) * 100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2 text-muted">{workflow.executions}</td>
                      <td className="px-4 py-2 text-muted">
                        {workflow.success_rate === null ? "—" : `${workflow.success_rate} %`}
                      </td>
                      <td className="px-4 py-2 text-muted">
                        {formatDuration(workflow.avg_duration_ms)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
