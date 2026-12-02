"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, GitCompare } from "lucide-react";
import { Card } from "@/components/ui/card";
import { executionsApi } from "@/lib/api";
import type { ComparisonStep, ComparisonSummary } from "@/types";

const STATUS_STYLES: Record<string, string> = {
  pending: "text-zinc-400",
  running: "text-blue-300",
  paused: "text-amber-300",
  completed: "text-emerald-300",
  completed_with_errors: "text-amber-200",
  failed: "text-rose-300",
  cancelled: "text-zinc-500",
  skipped: "text-zinc-500",
};

function duration(ms: number | null): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function Side({ label, side }: { label: string; side: ComparisonSummary }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-xs uppercase tracking-wide text-zinc-500">{label}</span>
        <Link href={`/dashboard/executions/${side.id}`} className="text-xs text-zinc-400 hover:text-zinc-200">
          #{side.id}
        </Link>
      </div>
      <p className={`mt-1 text-lg font-medium ${STATUS_STYLES[side.status] ?? "text-zinc-300"}`}>
        {side.status.replace(/_/g, " ")}
      </p>
      <dl className="mt-3 space-y-1 text-xs text-zinc-500">
        <div className="flex justify-between gap-3">
          <dt>duration</dt>
          <dd className="text-zinc-300">{duration(side.duration_ms)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>trigger</dt>
          <dd className="text-zinc-300">{side.triggered_by ?? "—"}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>definition</dt>
          <dd className="text-zinc-300">{side.version_number ? `v${side.version_number}` : "—"}</dd>
        </div>
      </dl>
      {side.error_message && (
        <p className="mt-3 line-clamp-3 text-xs text-rose-300">{side.error_message}</p>
      )}
    </div>
  );
}

function StepRow({ step, divergent }: { step: ComparisonStep; divergent: boolean }) {
  return (
    <tr
      className={`border-b border-zinc-800/60 last:border-0 ${
        divergent ? "bg-amber-950/20" : ""
      }`}
    >
      <td className="px-4 py-2.5">
        <div className="text-sm text-zinc-200">{step.label ?? `step #${step.step_id}`}</div>
        <div className="text-xs text-zinc-500">{step.step_type ?? "—"}</div>
      </td>
      <td className={`px-4 py-2.5 text-sm ${STATUS_STYLES[step.left.status ?? ""] ?? "text-zinc-500"}`}>
        {step.left.status ?? "not reached"}
        {step.left.attempts !== null && step.left.attempts > 1 && (
          <span className="ml-1 text-xs text-zinc-500">×{step.left.attempts}</span>
        )}
      </td>
      <td className={`px-4 py-2.5 text-sm ${STATUS_STYLES[step.right.status ?? ""] ?? "text-zinc-500"}`}>
        {step.right.status ?? "not reached"}
        {step.right.attempts !== null && step.right.attempts > 1 && (
          <span className="ml-1 text-xs text-zinc-500">×{step.right.attempts}</span>
        )}
      </td>
      <td className="px-4 py-2.5 text-xs text-zinc-400">{duration(step.left.duration_ms)}</td>
      <td className="px-4 py-2.5 text-xs text-zinc-400">{duration(step.right.duration_ms)}</td>
      <td className="px-4 py-2.5 text-xs">
        {step.same_output ? (
          <span className="text-zinc-500">same</span>
        ) : (
          <span className="text-amber-300">changed</span>
        )}
      </td>
    </tr>
  );
}

export default function CompareExecutionsPage() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const executionId = Number(params.id);
  const withId = search.get("with") ? Number(search.get("with")) : undefined;

  const { data, isLoading, error } = useQuery({
    queryKey: ["execution-compare", executionId, withId],
    queryFn: () => executionsApi.compare(executionId, withId),
    enabled: Number.isFinite(executionId),
  });

  const comparison = data?.data;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Link
            href={`/dashboard/executions/${executionId}`}
            className="inline-flex items-center text-sm text-zinc-500 hover:text-zinc-300"
          >
            <ArrowLeft className="mr-1 h-4 w-4" /> Retour à l&apos;exécution
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold text-zinc-100">
            <GitCompare className="h-5 w-5 text-violet-400" />
            Comparaison
          </h1>
        </div>
      </div>

      {isLoading && <Card className="p-8 text-center text-zinc-500">Chargement…</Card>}

      {error && (
        <Card className="p-6 text-sm text-rose-300">{(error as Error).message}</Card>
      )}

      {comparison && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Side label="Exécution courante" side={comparison.left} />
            <Side label="Comparée à" side={comparison.right} />
          </div>

          {!comparison.same_definition && (
            <div className="rounded-lg border border-amber-900/60 bg-amber-950/30 p-3 text-sm text-amber-200">
              Le workflow a changé entre les deux exécutions : les définitions diffèrent, la
              comparaison porte sur les étapes encore présentes.
            </div>
          )}

          {comparison.first_divergence ? (
            <div className="rounded-lg border border-amber-900/60 bg-amber-950/30 p-3 text-sm text-amber-200">
              Première divergence à l&apos;étape{" "}
              <span className="font-medium">{comparison.first_divergence.label ?? comparison.first_divergence.step_id}</span>{" "}
              — {comparison.first_divergence.left_status ?? "non atteinte"} ici,{" "}
              {comparison.first_divergence.right_status ?? "non atteinte"} dans l&apos;autre.
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/30 p-3 text-sm text-emerald-200">
              Aucune divergence de statut : les deux exécutions se sont comportées pareil.
            </div>
          )}

          <Card className="overflow-hidden">
            <table className="w-full text-left">
              <thead className="border-b border-zinc-800 bg-zinc-900/60 text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Étape</th>
                  <th className="px-4 py-2 font-medium">Ici</th>
                  <th className="px-4 py-2 font-medium">L&apos;autre</th>
                  <th className="px-4 py-2 font-medium">Durée</th>
                  <th className="px-4 py-2 font-medium">Durée</th>
                  <th className="px-4 py-2 font-medium">Sortie</th>
                </tr>
              </thead>
              <tbody>
                {comparison.steps.map((step) => (
                  <StepRow
                    key={step.step_id}
                    step={step}
                    divergent={comparison.first_divergence?.step_id === step.step_id}
                  />
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
