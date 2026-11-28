"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clock, Workflow, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { templatesApi } from "@/lib/api";

const ICONS: Record<string, React.ReactNode> = {
  Zap: <Zap className="h-6 w-6" />,
  Clock: <Clock className="h-6 w-6" />,
  Workflow: <Workflow className="h-6 w-6" />,
};

export default function TemplateBrowser({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["templates"],
    queryFn: templatesApi.list,
    enabled: open,
  });

  const instantiate = useMutation({
    mutationFn: (key: string) => templatesApi.instantiate(key),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow créé à partir du template");
      onOpenChange(false);
      router.push(`/dashboard/workflows/${result.data.id}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!open) return null;

  const templates = data?.data ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-zinc-100">Créer à partir d&apos;un template</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Un workflow complet (étapes + connexions) prêt à configurer.
            </p>
          </div>
          <Button
            variant="ghost"
            className="text-zinc-500 hover:text-zinc-300"
            onClick={() => onOpenChange(false)}
          >
            ✕
          </Button>
        </div>

        {isLoading ? (
          <p className="p-6 text-sm text-zinc-500">Chargement…</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((template) => (
              <Card
                key={template.key}
                className="flex flex-col border-zinc-800 bg-zinc-900 p-4 transition-colors hover:bg-zinc-800/50"
              >
                <div className="mb-3 flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-violet-600/20 bg-violet-600/10 text-violet-400">
                    {ICONS[template.icon] || <Workflow className="h-6 w-6" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-medium leading-tight text-zinc-200">{template.name}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{template.description}</p>
                  </div>
                </div>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="border-zinc-700 text-xs text-zinc-500">
                    {template.steps} étapes
                  </Badge>
                  <Badge variant="outline" className="border-violet-700/50 text-xs text-violet-400">
                    {template.category}
                  </Badge>
                </div>
                <div className="mt-auto">
                  <Button
                    size="sm"
                    className="w-full bg-violet-600 text-xs hover:bg-violet-500"
                    disabled={instantiate.isPending}
                    onClick={() => instantiate.mutate(template.key)}
                  >
                    {instantiate.isPending && instantiate.variables === template.key
                      ? "Création…"
                      : "Utiliser ce template"}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
