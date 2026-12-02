"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, History, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { workflowsApi } from "@/lib/api";
import type { WorkflowVersionRow } from "@/types";

function when(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function VersionRow({
  workflowId,
  version,
  onRestore,
  restoring,
}: {
  workflowId: number;
  version: WorkflowVersionRow;
  onRestore: (version: WorkflowVersionRow) => void;
  restoring: boolean;
}) {
  return (
    <tr className={`border-b border-zinc-800/60 last:border-0 ${version.is_current ? "bg-emerald-950/20" : ""}`}>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-zinc-200">v{version.version_number}</span>
          {version.is_current && (
            <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-xs text-emerald-300">actuelle</span>
          )}
        </div>
        <div className="text-xs text-zinc-500">{when(version.created_at)}</div>
      </td>
      <td className="px-4 py-3 text-sm text-zinc-300">
        {version.steps} étape{version.steps > 1 ? "s" : ""}
        <span className="text-xs text-zinc-500"> · {version.connections} lien{version.connections > 1 ? "s" : ""}</span>
      </td>
      <td className="px-4 py-3 text-sm text-zinc-300">
        {version.executions_count > 0 ? (
          <>
            {version.executions_count} exécution{version.executions_count > 1 ? "s" : ""}
          </>
        ) : (
          <span className="text-zinc-600">jamais exécutée</span>
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <button
          type="button"
          disabled={version.is_current || restoring}
          onClick={() => onRestore(version)}
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restaurer
        </button>
      </td>
    </tr>
  );
}

export default function WorkflowHistoryPage() {
  const params = useParams<{ id: string }>();
  const workflowId = Number(params.id);
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["workflow-versions", workflowId],
    queryFn: () => workflowsApi.versions(workflowId),
    enabled: Number.isFinite(workflowId),
  });

  const restore = useMutation({
    mutationFn: (versionId: number) => workflowsApi.restoreVersion(workflowId, versionId),
    onSuccess: (result) => {
      toast.success(
        `v${result.data.restored_from} restaurée en v${result.data.version} — l'historique est conservé.`
      );
      queryClient.invalidateQueries({ queryKey: ["workflow-versions", workflowId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const versions = data?.data ?? [];

  return (
    <div className="space-y-4">
      <div>
        <Link
          href={`/dashboard/workflows/${workflowId}`}
          className="inline-flex items-center text-sm text-zinc-500 hover:text-zinc-300"
        >
          <ArrowLeft className="mr-1 h-4 w-4" /> Retour au workflow
        </Link>
        <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold text-zinc-100">
          <History className="h-5 w-5 text-violet-400" />
          Historique des versions
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Une version est créée à chaque changement réel du graphe — pas quand on déplace un nœud.
          Restaurer ne réécrit rien : l&apos;ancienne définition redevient la version courante et
          une nouvelle version est créée.
        </p>
      </div>

      {isLoading && <Card className="p-8 text-center text-zinc-500">Chargement…</Card>}

      {error && <Card className="p-6 text-sm text-rose-300">{(error as Error).message}</Card>}

      {!isLoading && !error && versions.length === 0 && (
        <Card className="p-8 text-center text-zinc-500">
          Aucune version : déployez ou exécutez ce workflow une fois pour l&apos;épingler.
        </Card>
      )}

      {versions.length > 0 && (
        <Card className="overflow-hidden">
          <table className="w-full text-left">
            <thead className="border-b border-zinc-800 bg-zinc-900/60 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Version</th>
                <th className="px-4 py-2 font-medium">Contenu</th>
                <th className="px-4 py-2 font-medium">Exécutions</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {versions.map((version) => (
                <VersionRow
                  key={version.id}
                  workflowId={workflowId}
                  version={version}
                  restoring={restore.isPending}
                  onRestore={(target) => {
                    const ok = window.confirm(
                      `Restaurer la version ${target.version_number} ?\n\n` +
                        `Le graphe actuel sera remplacé par celui de cette version, et une nouvelle version sera créée. L'historique n'est pas effacé.`
                    );
                    if (ok) restore.mutate(target.id);
                  }}
                />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
