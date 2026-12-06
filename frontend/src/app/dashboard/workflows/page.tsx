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
  ArrowUpRight,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import { formatAgo } from "@/lib/format";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { workflowsApi } from "@/lib/api";
import type { Step } from "@/types";
import { useIsAdmin } from "@/lib/use-current-user";
import TemplateBrowser from "@/components/workflow/TemplateBrowser";

const WORKFLOW_STATUS_LABELS: Record<string, string> = {
  draft: "brouillon",
  active: "actif",
  paused: "en pause",
  archived: "archivé",
};

const statusColors: Record<string, string> = {
  draft: "border-rule-strong bg-raised text-muted",
  active: "border-good/30 bg-good/10 text-good",
  paused: "border-ochre/30 bg-ochre/10 text-ochre",
  archived: "border-rule bg-surface text-faint",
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

  const workflows = data?.data || [];

  const createMutation = useMutation({
    mutationFn: () =>
      workflowsApi.create({
        name: newName || "Nouveau workflow",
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
      toast.error("Erreur: " + err.message);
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
      toast.error("Erreur: " + err.message);
    },
  });

  const cloneMutation = useMutation({
    mutationFn: (id: number) => workflowsApi.clone(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow dupliqué");
    },
    onError: (err: Error) => {
      toast.error("Erreur: " + err.message);
    },
  });

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      const name =
        parsed.name || parsed.workflow?.name || "Workflow importé";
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
    <div>
      <Masthead
        title="Workflows"
        description="Créez, importez et gérez vos automatisations."
        meta={
          <div className="flex items-center gap-3">
            <MetaItem label="Total" value={workflows.length} />
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Importer
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImport}
            />
            <Button onClick={() => setShowTemplates(true)}>
              <Plus className="h-4 w-4" />
              Nouveau workflow
            </Button>
          </div>
        }
      />

      <div className="space-y-6 px-6 py-6 md:px-8">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <Input
            placeholder="Rechercher un workflow…"
            className="bg-inset border-rule-strong pl-9 text-paper placeholder:text-faint"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {isLoading ? (
          <div className="py-12 text-[13px] text-faint">Chargement…</div>
        ) : filtered.length === 0 ? (
          <div className="panel p-12 text-center">
            <Workflow className="mx-auto mb-3 h-10 w-10 text-faint" />
            <h3 className="text-[16px] font-semibold text-paper">
              Aucun workflow
            </h3>
            <p className="mt-1 text-[13px] text-muted">
              Créez votre premier workflow ou importez un fichier JSON.
            </p>
            <Button className="mt-5" onClick={() => setShowTemplates(true)}>
              <Plus className="h-4 w-4" />
              Créer un workflow
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filtered.map((wf) => (
              <div
                key={wf.id}
                className="panel group flex items-center justify-between gap-4 p-4 transition-colors hover:border-rule-strong hover:bg-raised"
              >
                <Link
                  href={`/dashboard/workflows/${wf.id}`}
                  className="flex min-w-0 flex-1 items-start gap-3.5"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius)] border border-rule-strong bg-inset text-signal-text">
                    <Workflow className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[14px] font-semibold text-paper group-hover:text-signal-text">
                        {wf.name}
                      </p>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-signal-text" />
                    </div>
                    {wf.description && (
                      <p className="mt-0.5 truncate text-[12px] text-muted">
                        {wf.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[11px] ${
                          statusColors[wf.status] || statusColors.draft
                        }`}
                      >
                        {WORKFLOW_STATUS_LABELS[wf.status] ?? wf.status}
                      </Badge>
                      {wf.tags?.map((tag) => (
                        <Badge
                          key={tag}
                          variant="outline"
                          className="border-rule-strong font-mono text-[11px] text-faint"
                        >
                          {tag}
                        </Badge>
                      ))}
                      <span className="numeral text-[11px] text-faint">
                        {formatAgo(wf.updated_at)}
                      </span>
                    </div>
                  </div>
                </Link>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0 text-faint hover:text-paper"
                      aria-label={`Actions pour ${wf.name}`}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="border-rule-strong bg-raised text-paper">
                    <DropdownMenuItem
                      onClick={() => router.push(`/dashboard/workflows/${wf.id}`)}
                    >
                      Ouvrir dans l&apos;atelier
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => cloneMutation.mutate(wf.id)}>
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
            ))}
          </div>
        )}
      </div>

      <TemplateBrowser open={showTemplates} onOpenChange={setShowTemplates} />

      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="panel w-full max-w-md p-6">
            <h2 className="text-[18px] font-semibold text-paper">
              Nouveau workflow
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label
                  className="mb-1.5 block text-[12px] font-medium text-muted"
                  htmlFor="workflow-name"
                >
                  Nom
                </label>
                <Input
                  id="workflow-name"
                  className="bg-inset border-rule-strong text-paper"
                  placeholder="Mon workflow"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
              </div>
              <div>
                <label
                  className="mb-1.5 block text-[12px] font-medium text-muted"
                  htmlFor="workflow-description"
                >
                  Description (optionnelle)
                </label>
                <textarea
                  id="workflow-description"
                  className="min-h-[72px] w-full resize-y rounded-[var(--radius)] border border-rule-strong bg-inset px-3 py-2 text-[13px] text-paper placeholder:text-faint focus:border-signal-text focus:outline-none"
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
                  disabled={createMutation.isPending}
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
