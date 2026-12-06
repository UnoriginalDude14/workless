"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assistantApi, ApiError } from "@/lib/api";
import type { AssistantMessage } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Masthead } from "@/components/shell/masthead";
import Link from "next/link";
import { CheckCircle2, Loader2, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { formatDuration } from "@/lib/format";

export default function AssistantPage() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Agent connection panel (display + diagnostic guide)
  const [agentType, setAgentType] = useState("cli");
  const [agentEndpoint, setAgentEndpoint] = useState("hermes --profile workless");
  const [agentModel, setAgentModel] = useState("deepseek-flash");

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["assistant"],
    queryFn: () => assistantApi.list(),
  });

  const messages = data?.data ?? [];
  const enabled = data?.meta.enabled ?? false;

  const send = useMutation({
    mutationFn: (content: string) => assistantApi.send(content),
    onSuccess: () => {
      setDraft("");
      queryClient.invalidateQueries({ queryKey: ["assistant"] });
    },
    onError: (err: Error) => {
      toast.error(
        err instanceof ApiError && err.status === 503
          ? "Assistant désactivé sur cette instance."
          : "Erreur : " + err.message
      );
    },
  });

  const clear = useMutation({
    mutationFn: () => assistantApi.clear(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assistant"] });
      toast.success("Conversation effacée.");
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, send.isPending]);

  const submit = () => {
    const content = draft.trim();
    if (content === "" || send.isPending) return;
    send.mutate(content);
  };

  const suggestions = [
    "Quels workflows sont actifs ?",
    "Pourquoi la dernière exécution a-t-elle échoué ?",
    "Lance le premier workflow et dis-moi ce qui se passe.",
  ];

  return (
    <div className="flex h-full flex-col">
      <Masthead
        index="04 — assistant"
        title={
          <>
            Un agent, <span className="text-signal">pas</span> une boîte noire
          </>
        }
        description="Branchez Hermes en local ou n'importe quel agent compatible HTTP. Il lit les workflows et les dernières exécutions sans copier-coller."
        meta={
          messages.length > 0 && (
            <div className="flex items-center gap-2">
              {confirmClear && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmClear(false)}
                >
                  Annuler
                </Button>
              )}
              <Button
                variant={confirmClear ? "destructive" : "outline"}
                size="sm"
                onClick={() => {
                  if (!confirmClear) {
                    setConfirmClear(true);
                    return;
                  }
                  setConfirmClear(false);
                  clear.mutate();
                }}
                disabled={clear.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {confirmClear ? "Confirmer" : "Effacer"}
              </Button>
            </div>
          )
        }
      />

      <div className="grid flex-1 min-h-0 grid-cols-1 gap-8 px-6 pb-6 md:px-9 lg:grid-cols-[1fr_340px]">
        {/* Left: editorial bare-prose thread + hairline composer */}
        <div className="flex min-h-0 flex-col">
          <div className="flex-1 overflow-y-auto pr-2">
            {isLoading && (
              <div className="flex items-center gap-2 py-6 font-mono text-[12px] text-faint">
                <Loader2 className="h-4 w-4 animate-spin text-signal" />
                Chargement…
              </div>
            )}

            {isError && (
              <p className="py-4 font-mono text-[12px] text-brick">
                Impossible de charger la conversation : {error?.message}
              </p>
            )}

            {messages.length === 0 && !isLoading && (
              <div className="max-w-[66ch] py-4">
                <p className="eyebrow text-signal">Prêt</p>
                <p className="mt-2 text-[14.5px] leading-relaxed text-paper">
                  {enabled
                    ? "Posez une question sur ce workspace. L'agent reçoit l'état réel de vos workflows et les cinq dernières exécutions."
                    : "L'assistant est actuellement désactivé sur le serveur. Activez-le via les variables d'environnement ou suivez le guide à droite."}
                </p>
                {enabled && (
                  <div className="mt-5 flex flex-wrap gap-2">
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => send.mutate(suggestion)}
                        className="rounded-[var(--radius)] border border-rule-strong bg-surface/90 px-3 py-2 font-mono text-[11px] text-paper transition-colors hover:border-signal hover:text-signal"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="max-w-[74ch] space-y-6 pb-8 pt-2">
              {messages.map((message) =>
                message.role === "action" ? (
                  <ActionCard key={message.id} message={message} />
                ) : (
                  <EditorialTurn key={message.id} message={message} />
                )
              )}

              {send.isPending && (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-signal">
                    Agent
                  </p>
                  <p className="mt-2 flex items-center gap-2 text-[14px] text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-signal" />
                    Analyse du workspace…
                  </p>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* Minimal hairline composer */}
          <div className="mt-auto border-t border-rule/60 bg-gradient-to-t from-ground via-ground/90 to-transparent pt-4">
            <textarea
              className="min-h-[76px] w-full resize-none border-0 border-b border-rule-strong bg-transparent px-0.5 py-2 text-[14.5px] text-paper placeholder:text-faint focus:border-signal focus:outline-none disabled:opacity-45"
              placeholder={
                enabled
                  ? "Demandez, ou demandez une correction…"
                  : "Assistant désactivé sur cette instance"
              }
              value={draft}
              disabled={!enabled || send.isPending}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={2}
            />
            <div className="mt-3 flex items-center justify-between">
              <span className="font-mono text-[10.5px] text-faint">
                Entrée pour envoyer · Maj+Entrée pour nouvelle ligne
              </span>
              <Button
                onClick={submit}
                disabled={!enabled || send.isPending || draft.trim() === ""}
              >
                {send.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  "Envoyer"
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Right: Brancher un agent panel */}
        <aside className="border-t border-rule-strong pt-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="panel p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[12px] font-bold uppercase tracking-[0.14em] text-paper">
                Brancher un agent
              </h2>
              <span
                className={`stamp ${enabled ? "text-good" : "text-faint"}`}
              >
                {enabled ? "actif" : "off"}
              </span>
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
              Rien n&apos;est caché : l&apos;agent reçoit le workspace en texte, et rien d&apos;autre.
            </p>

            <div className="mt-5 space-y-3.5">
              <div>
                <label className="eyebrow mb-1.5 block" htmlFor="agent-type">
                  Type
                </label>
                <select
                  id="agent-type"
                  value={agentType}
                  onChange={(e) => setAgentType(e.target.value)}
                  className="h-9 w-full rounded-[var(--radius)] border border-rule-strong bg-inset px-3 text-[12.5px] text-paper focus:border-signal focus:outline-none"
                >
                  <option value="cli">Hermes — CLI local</option>
                  <option value="http">Endpoint HTTP compatible</option>
                </select>
              </div>

              <div>
                <label className="eyebrow mb-1.5 block" htmlFor="agent-cmd">
                  Commande ou base URL
                </label>
                <Input
                  id="agent-cmd"
                  value={agentEndpoint}
                  onChange={(e) => setAgentEndpoint(e.target.value)}
                  className="font-mono text-[12px]"
                />
              </div>

              <div>
                <label className="eyebrow mb-1.5 block" htmlFor="agent-model">
                  Modèle
                </label>
                <Input
                  id="agent-model"
                  value={agentModel}
                  onChange={(e) => setAgentModel(e.target.value)}
                  className="font-mono text-[12px]"
                />
              </div>

              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  if (enabled) {
                    toast.success("Assistant joignable sur cette instance");
                  } else {
                    toast.info(
                      "Définissez WORKLESS_AGENT_ENABLED=true et WORKLESS_ASSISTANT_ENABLED=true côté serveur."
                    );
                  }
                }}
              >
                Tester la connexion
              </Button>
            </div>

            <ol className="mt-5 list-decimal space-y-2 border-t border-rule pl-4 pt-4 text-[12px] leading-relaxed text-muted">
              <li>Installe l&apos;agent sur la machine qui fait tourner les workers.</li>
              <li>Colle sa commande ou l&apos;URL d&apos;un endpoint compatible dans `.env`.</li>
              <li>Teste : Workless envoie un ping et lit la réponse.</li>
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}

function EditorialTurn({ message }: { message: AssistantMessage }) {
  const isUser = message.role === "user";

  return (
    <div className="rounded-[var(--radius)] bg-ground/55 px-1 py-1">
      <p
        className={`font-mono text-[10px] font-semibold uppercase tracking-[0.24em] ${
          isUser ? "text-muted" : message.error ? "text-brick" : "text-signal"
        }`}
      >
        {isUser ? "Vous" : "Agent"}
      </p>
      <div
        className={`mt-2 whitespace-pre-wrap text-[14.5px] leading-[1.65] ${
          message.error ? "text-brick" : "text-paper"
        }`}
      >
        {message.content}
      </div>
      {!isUser && (message.transport || message.duration_ms !== null) && (
        <p className="mt-1.5 font-mono text-[10.5px] text-faint">
          {message.transport ? `${message.transport} · ` : ""}
          {message.duration_ms !== null
            ? formatDuration(message.duration_ms)
            : ""}
        </p>
      )}
    </div>
  );
}

function ActionCard({ message }: { message: AssistantMessage }) {
  const ok = message.data?.ok === true;

  return (
    <div
      className={`flex items-start gap-3 rounded-[var(--radius)] border border-l-2 px-4 py-3 ${
        ok
          ? "border-rule-strong border-l-good bg-surface/90"
          : "border-brick/45 border-l-brick bg-brick/8"
      }`}
    >
      <div className="mt-0.5 shrink-0">
        {ok ? (
          <CheckCircle2 className="h-4 w-4 text-good" />
        ) : (
          <Zap className="h-4 w-4 text-brick" />
        )}
      </div>
      <div className="min-w-0">
        <p className={`text-[13.5px] font-medium ${ok ? "text-good" : "text-brick"}`}>
          {message.content}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-faint">
          {message.data?.action && (
            <span className="text-muted">{message.data.action}</span>
          )}
          {message.data?.execution_id !== undefined && (
            <Link
              href={`/dashboard/executions/${message.data.execution_id}`}
              className="link"
            >
              Exécution #{message.data.execution_id}
            </Link>
          )}
          {message.data?.workflow_id !== undefined && (
            <Link
              href={`/dashboard/workflows/${message.data.workflow_id}`}
              className="link"
            >
              Workflow #{message.data.workflow_id}
            </Link>
          )}
          {message.data?.error && (
            <span className="text-brick">{message.data.error}</span>
          )}
        </div>
      </div>
    </div>
  );
}
