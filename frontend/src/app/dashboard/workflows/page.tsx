"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  Workflow,
  MoreHorizontal,
  Upload,
  Download,
  Copy,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import { WorkflowMiniGraph } from "@/components/workflow/WorkflowMiniGraph";
import { formatAgo } from "@/lib/format";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { executionsApi, workflowsApi } from "@/lib/api";
import type { Step } from "@/types";
import { useIsAdmin } from "@/lib/use-current-user";
import TemplateBrowser from "@/components/workflow/TemplateBrowser";

const WORKFLOW_STATUS_LABELS: Record<string, string> = {
  draft: "brouillon",
  active: "actif",
  paused: "en pause",
  archived: "archivé",
};

export default function WorkflowsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [showNewModal, setShowNewModal] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => workflowsApi.list(),
  });

  const { data: execData } = useQuery({
    queryKey: ["executions", "workflows-stats"],
    queryFn: () => executionsApi.all({ per_page: "100" }),
  });

  const workflows = data?.data || [];
  const runs = execData?.data || [];

  const statsByWf = new Map<number, { count: number; hasFailure: boolean }>();
  for (const run of runs) {
    const entry = statsByWf.get(run.workflow_id) ?? { count: 0, hasFailure: false };
    entry.count += 1;
    if (run.status === "failed" || run.status === "completed_with_errors") {
      entry.hasFailure = true;
    }
    statsByWf.set(run.workflow_id, entry);
  }

  const normalizedNewName = newName.trim().toLowerCase();
  const nameConflict =
    normalizedNewName.length > 0 &&
    workflows.some((w) => w.name.trim().toLowerCase() === normalizedNewName);

  const createMutation = useMutation({
    mutationFn: () =>
      workflowsApi.create({
        name: newName.trim() || "Nouveau workflow",
        description: newDescription || null,
        status: "draft",
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow créé");
      setShowNewModal(false);
      setNewName("");
      setNewDescription("");
      if (res.data?.id) {
        router.push(`/dashboard/workflows/${res.data.id}`);
      }
    },
    onError: (err: Error) => {
      toast.error("Erreur : " + err.message);
    },
  });

  const isAdmin = useIsAdmin();

  const deleteMutation = useMutation({
    mutationFn: (id: number) => workflowsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow archivé");
    },
    onError: (err: Error) => {
      toast.error("Erreur : " + err.message);
    },
  });

  const cloneMutation = useMutation({
    mutationFn: (id: number) => workflowsApi.clone(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow dupliqué");
    },
    onError: (err: Error) => {
      toast.error("Erreur : " + err.message);
    },
  });

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      const name = parsed.name || parsed.workflow?.name || "Workflow importé";
      const description =
        parsed.description || parsed.workflow?.description || null;

      const importedSteps = (parsed.steps ||
        parsed.workflow?.steps ||
        []) as Record<string, unknown>[];

      const res = await workflowsApi.import({
        name,
        description,
        steps: importedSteps.map((step) => ({
          step_type: (step.step_type || step.type || "action") as Step["step_type"],
          label: (step.label as string) || "",
          config: (step.config as Record<string, unknown>) || {},
          position_x:
            (step.position_x as number) ??
            (step.position as { x?: number })?.x ??
            250,
          position_y:
            (step.position_y as number) ??
            (step.position as { y?: number })?.y ??
            0,
        })),
        connections: (parsed.connections || []) as {
          source_step_index: number;
          target_step_index: number;
          type?: "success" | "error";
        }[],
      });

      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow importé");
      router.push(`/dashboard/workflows/${res.data.id}`);
    } catch (err) {
      toast.error(
        "Erreur lors de l'import : " +
          (err instanceof Error ? err.message : "Fichier invalide")
      );
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const filtered = workflows.filter((w) =>
    w.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="pb-12">
      <Masthead
        index="02 — atelier"
        title="Vos"
        accent="workflows"
        description="Chaque tuile résume un graphe et son activité. Cliquez pour ouvrir l'atelier 3D."
        meta={
          <div className="flex flex-wrap items-center gap-3">
            <MetaItem label="Total" value={workflows.length} />
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Importer
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImport}
            />
            <Button variant="outline" onClick={() => setShowTemplates(true)}>
              Modèles
            </Button>
            <Button onClick={() => setShowNewModal(true)}>
              <Plus className="h-3.5 w-3.5" />
              Nouveau workflow
            </Button>
          </div>
        }
      />

      <div className="space-y-6 px-6 md:px-9">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <Input
            placeholder="Rechercher un workflow…"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {isLoading ? (
          <div className="py-12 font-mono text-[12px] text-faint">Chargement…</div>
        ) : filtered.length === 0 ? (
          <div className="panel p-14 text-center">
            <Workflow className="mx-auto mb-3 h-10 w-10 text-signal/60" />
            <h3 className="text-[17px] font-bold uppercase text-paper">
              Aucun workflow
            </h3>
            <p className="mt-1.5 text-[13px] text-muted">
              Créez votre premier workflow ou partez d&apos;un modèle prêt à l&apos;emploi.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Button variant="outline" onClick={() => setShowTemplates(true)}>
                Parcourir les modèles
              </Button>
              <Button onClick={() => setShowNewModal(true)}>
                <Plus className="h-3.5 w-3.5" />
                Créer un workflow
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((wf) => {
              const stats = statsByWf.get(wf.id) ?? { count: 0, hasFailure: false };
              return (
                <div
                  key={wf.id}
                  className="wf-tile group flex min-h-[188px] flex-col p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] tracking-[0.18em] text-faint">
                      #{wf.id} · {formatAgo(wf.updated_at)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="rounded-[var(--radius)] p-1 text-faint transition-colors hover:bg-raised hover:text-signal"
                          aria-label={`Actions pour ${wf.name}`}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent className="border-rule-strong bg-raised text-paper">
                        <DropdownMenuItem
                          onClick={() =>
                            router.push(`/dashboard/workflows/${wf.id}`)
                          }
                        >
                          Ouvrir dans l&apos;atelier
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => cloneMutation.mutate(wf.id)}
                        >
                          <Copy className="mr-2 h-3.5 w-3.5" />
                          Dupliquer
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={async () => {
                            try {
                              const res = await workflowsApi.get(wf.id);
                              const workflow = res.data;
                              const stepsRes = await fetch(
                                `${
                                  process.env.NEXT_PUBLIC_API_URL ||
                                  "http://localhost:8000/api"
                                }/workflows/${wf.id}/steps`
                              );
                              const stepsData = (await stepsRes.json()) as {
                                data?: Step[];
                              };
                              const exportData = {
                                name: workflow.name,
                                description: workflow.description,
                                status: workflow.status,
                                steps: (stepsData.data || []).map((s) => ({
                                  step_type: s.step_type,
                                  label: s.label,
                                  config: s.config,
                                  position_x: s.position_x,
                                  position_y: s.position_y,
                                })),
                              };
                              const blob = new Blob(
                                [JSON.stringify(exportData, null, 2)],
                                { type: "application/json" }
                              );
                              const url = URL.createObjectURL(blob);
                              const a = window.document.createElement("a");
                              a.href = url;
                              a.download = `${workflow.name.replace(/\s+/g, "_")}.json`;
                              a.click();
                              URL.revokeObjectURL(url);
                              toast.success("Workflow exporté");
                            } catch {
                              toast.error("Erreur lors de l'export");
                            }
                          }}
                        >
                          <Download className="mr-2 h-3.5 w-3.5" />
                          Exporter JSON
                        </DropdownMenuItem>
                        {isAdmin && (
                          <DropdownMenuItem
                            className="text-brick"
                            onClick={() => {
                              if (confirm("Archiver ce workflow ?")) {
                                deleteMutation.mutate(wf.id);
                              }
                            }}
                          >
                            Archiver
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <Link
                    href={`/dashboard/workflows/${wf.id}`}
                    className="flex flex-1 flex-col"
                  >
                    <h3 className="mt-1.5 truncate text-[17px] font-bold text-paper transition-colors group-hover:text-signal">
                      {wf.name}
                    </h3>
                    <p className="mt-0.5 truncate text-[12px] text-muted">
                      {wf.description || "Aucune description"}
                    </p>

                    <WorkflowMiniGraph seed={wf.id} failed={stats.hasFailure} />

                    <div className="mt-auto flex items-center justify-between pt-2">
                      <span
                        className={`stamp ${
                          stats.hasFailure
                            ? "text-brick"
                            : wf.status === "active"
                              ? "text-good"
                              : wf.status === "paused"
                                ? "text-ochre"
                                : "text-faint"
                        }`}
                      >
                        {stats.hasFailure
                          ? "échec"
                          : (WORKFLOW_STATUS_LABELS[wf.status] ?? wf.status)}
                      </span>
                      <span
                        className={`text-[16px] ${
                          stats.hasFailure
                            ? "num-glow-red"
                            : stats.count > 0
                              ? "num-glow-gold"
                              : "numeral text-faint"
                        }`}
                        title="Exécutions récentes"
                      >
                        {stats.count}
                      </span>
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <TemplateBrowser open={showTemplates} onOpenChange={setShowTemplates} />

      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="panel w-full max-w-md border-t-2 border-t-signal p-6">
            <p className="kicker-gold">Atelier</p>
            <h2 className="mt-1 text-[19px] font-bold uppercase text-paper">
              Nouveau workflow
            </h2>
            <p className="mt-1 text-[12.5px] text-muted">
              Donnez-lui un nom unique dans ce workspace.
            </p>
            <div className="mt-5 space-y-4">
              <div>
                <label className="eyebrow mb-2 block" htmlFor="workflow-name">
                  Nom
                </label>
                <Input
                  id="workflow-name"
                  placeholder="Ex. Veille CVE quotidienne"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
                {nameConflict && (
                  <p className="num-glow-red mt-2 text-[11.5px]">
                    Un workflow nommé « {newName.trim()} » existe déjà.
                  </p>
                )}
              </div>
              <div>
                <label
                  className="eyebrow mb-2 block"
                  htmlFor="workflow-description"
                >
                  Description (optionnelle)
                </label>
                <textarea
                  id="workflow-description"
                  className="min-h-[76px] w-full resize-y rounded-[var(--radius)] border border-rule-strong bg-inset px-3 py-2 text-[13px] text-paper placeholder:text-faint focus:border-signal focus:outline-none"
                  placeholder="À quoi sert ce workflow…"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="ghost"
                  onClick={() => setShowNewModal(false)}
                >
                  Annuler
                </Button>
                <Button
                  onClick={() => createMutation.mutate()}
                  disabled={
                    createMutation.isPending ||
                    newName.trim().length < 2 ||
                    nameConflict
                  }
                >
                  {createMutation.isPending ? "Création…" : "Créer"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
