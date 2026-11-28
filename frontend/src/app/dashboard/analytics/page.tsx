"use client";

import { useState } from "react";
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
    <div className="rounded-md border border-zinc-700 bg-zinc-900 p-3 text-sm">
      <p className="mb-1 text-zinc-400">{label}</p>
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
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Activity;
  tone: string;
}) {
  return (
    <Card className="border-zinc-800 bg-zinc-900 p-4">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${tone}`} />
        <p className="text-xs uppercase tracking-wider text-zinc-500">{label}</p>
      </div>
      <p className="mt-3 text-3xl font-bold text-zinc-100">{value}</p>
      <p className="mt-1 text-xs text-zinc-500">{detail}</p>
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
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Analytics</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Exécutions réelles du workspace sur {days} jours
          </p>
        </div>
        <div className="flex gap-1">
          {WINDOWS.map((value) => (
            <button
              key={value}
              onClick={() => setDays(value)}
              className={`rounded-md border px-2.5 py-1 text-xs ${
                days === value
                  ? "border-zinc-600 bg-zinc-800 text-zinc-100"
                  : "border-zinc-800 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {value} j
            </button>
          ))}
        </div>
      </div>

      {isError && (
        <Card className="border-rose-900 bg-rose-950/30 p-4 text-sm text-rose-300">
          Impossible de charger les statistiques.
        </Card>
      )}

      {isLoading || !summary || !totals ? (
        <div className="p-10 text-center text-sm text-zinc-500">Chargement…</div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Exécutions"
              value={String(totals.executions)}
              detail={`${totals.running} en cours`}
              icon={Activity}
              tone="text-violet-400"
            />
            <StatCard
              label="Taux de succès"
              value={totals.success_rate === null ? "—" : `${totals.success_rate} %`}
              detail={`${totals.succeeded} réussies`}
              icon={CheckCircle2}
              tone="text-emerald-400"
            />
            <StatCard
              label="Durée moyenne"
              value={formatDuration(totals.avg_duration_ms)}
              detail={`médiane ${formatDuration(totals.median_duration_ms)}`}
              icon={Clock}
              tone="text-sky-400"
            />
            <StatCard
              label="Échecs"
              value={String(totals.failed)}
              detail={`${totals.active_workflows}/${totals.workflows} workflows actifs`}
              icon={XCircle}
              tone="text-rose-400"
            />
          </div>

          <Card className="border-zinc-800 bg-zinc-900 p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium text-zinc-300">Exécutions par jour</h2>
              <div className="flex items-center gap-3 text-xs text-zinc-500">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-emerald-500" /> réussies
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-rose-500" /> échouées
                </span>
              </div>
            </div>

            {hasData ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} barCategoryGap="20%">
                    <CartesianGrid stroke="#27272a" vertical={false} />
                    <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717a" fontSize={11} tickLine={false} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "#27272a" }} />
                    <Bar dataKey="Réussies" stackId="runs" fill="#10b981" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="Échouées" stackId="runs" fill="#f43f5e" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-16 text-center text-sm text-zinc-500">
                Aucune exécution sur les {days} derniers jours.
              </p>
            )}
          </Card>

          <Card className="border-zinc-800 bg-zinc-900">
            <div className="border-b border-zinc-800 px-4 py-3">
              <h2 className="text-sm font-medium text-zinc-300">Workflows les plus exécutés</h2>
            </div>
            {summary.workflows.length === 0 ? (
              <p className="p-6 text-sm text-zinc-500">Pas encore de données.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-zinc-500">
                    <th className="px-4 py-2">Workflow</th>
                    <th className="px-4 py-2">Exécutions</th>
                    <th className="px-4 py-2">Succès</th>
                    <th className="px-4 py-2">Durée moyenne</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.workflows.map((workflow) => (
                    <tr key={workflow.id} className="border-t border-zinc-800/60">
                      <td className="px-4 py-2">
                        <Link
                          href={`/dashboard/workflows/${workflow.id}`}
                          className="text-zinc-200 hover:text-violet-300"
                        >
                          {workflow.name}
                        </Link>
                      </td>
                      <td className="px-4 py-2 text-zinc-400">{workflow.executions}</td>
                      <td className="px-4 py-2 text-zinc-400">
                        {workflow.success_rate === null ? "—" : `${workflow.success_rate} %`}
                      </td>
                      <td className="px-4 py-2 text-zinc-400">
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
