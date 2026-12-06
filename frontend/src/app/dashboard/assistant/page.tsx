"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assistantApi, ApiError } from "@/lib/api";
import type { AssistantMessage } from "@/types";
import { Button } from "@/components/ui/button";
import { Masthead } from "@/components/shell/masthead";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  CornerDownLeft,
  Loader2,
  Send,
  Trash2,
  User,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { formatDuration } from "@/lib/format";

export default function AssistantPage() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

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
        title="Assistant"
        description="Interrogez l'état réel de ce workspace : workflows, dernières exécutions et erreurs."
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
                variant="outline"
                size="sm"
                className={
                  confirmClear
                    ? "border-brick/40 text-brick hover:bg-brick/10"
                    : "text-muted hover:text-brick"
                }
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
                {confirmClear ? "Confirmer l'effacement" : "Effacer"}
              </Button>
            </div>
          )
        }
      />

      <div className="flex-1 overflow-y-auto px-6 py-6 md:px-8">
        {isLoading && (
          <div className="flex items-center gap-2 text-[13px] text-faint">
            <Loader2 className="h-4 w-4 animate-spin" />
            Chargement…
          </div>
        )}

        {isError && (
          <p className="text-[13px] text-brick">
            Impossible de charger la conversation : {error?.message}
          </p>
        )}

        {!isLoading && !enabled && (
          <div className="panel max-w-2xl border-ochre/40 bg-ochre/5 p-5">
            <p className="text-[14px] font-medium text-ochre">
              L&apos;Assistant est désactivé sur cette instance.
            </p>
            <p className="mt-2 text-[13px] text-muted">
              Configurez le binaire de l&apos;agent (ou un endpoint compatible)
              et les variables suivantes :
            </p>
            <pre className="mt-3 rounded-[var(--radius)] border border-rule bg-inset px-3.5 py-2.5 font-mono text-[12px] text-paper">
              {`WORKLESS_AGENT_ENABLED=true
WORKLESS_ASSISTANT_ENABLED=true
WORKLESS_AGENT_BINARY=hermes`}
            </pre>
            <p className="mt-2.5 text-[12px] text-faint">
              Dans un conteneur Docker, utilisez le transport HTTP.
            </p>
          </div>
        )}

        {messages.length === 0 && enabled && (
          <div className="mx-auto max-w-3xl py-6">
            <div className="panel p-6">
              <div className="flex items-center gap-2.5 text-signal-text">
                <Bot className="h-5 w-5" />
                <h2 className="text-[16px] font-semibold text-paper">
                  Prêt à inspecter le workspace
                </h2>
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                Posez une question sur vos workflows ou vos exécutions récentes.
                L&apos;agent reçoit directement l&apos;état du workspace sans copier-coller.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    onClick={() => send.mutate(suggestion)}
                    className="rounded-[var(--radius)] border border-rule-strong bg-inset px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-signal-text hover:bg-raised"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="mx-auto max-w-3xl space-y-4">
          {messages.map((message) =>
            message.role === "action" ? (
              <ActionCard key={message.id} message={message} />
            ) : (
              <Bubble key={message.id} message={message} />
            )
          )}

          {send.isPending && (
            <div className="flex items-start gap-3">
              <div className="mt-1 flex h-7 w-7 items-center justify-center rounded-[var(--radius)] border border-rule-strong bg-surface">
                <Bot className="h-4 w-4 text-signal-text" />
              </div>
              <div className="panel flex items-center gap-2 px-4 py-3 text-[13px] text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-signal-text" />
                L&apos;agent compose sa réponse…
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-rule bg-ground px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            className="min-h-[44px] flex-1 resize-y rounded-[var(--radius)] border border-rule-strong bg-inset px-3.5 py-2.5 text-[13px] text-paper placeholder:text-faint focus:border-signal-text focus:outline-none disabled:opacity-50"
            placeholder={
              enabled
                ? "Écrivez votre question… (Entrée pour envoyer)"
                : "Assistant désactivé"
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
            rows={1}
          />
          <Button
            onClick={submit}
            disabled={!enabled || send.isPending || draft.trim() === ""}
          >
            {send.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Envoyer</span>
          </Button>
        </div>
        <p className="mx-auto mt-2 flex max-w-3xl items-center gap-1.5 text-[11px] text-faint">
          <CornerDownLeft className="h-3 w-3" />
          Entrée pour envoyer · Maj+Entrée pour revenir à la ligne.
        </p>
      </div>
    </div>
  );
}

function ActionCard({ message }: { message: AssistantMessage }) {
  const ok = message.data?.ok === true;

  return (
    <div
      className={`flex items-start gap-3 rounded-[var(--radius)] border px-4 py-3 ${
        ok
          ? "border-good/30 bg-good/5"
          : "border-brick/30 bg-brick/5"
      }`}
    >
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius)] ${
          ok ? "bg-good/15 text-good" : "bg-brick/15 text-brick"
        }`}
      >
        {ok ? (
          <CheckCircle2 className="h-4 w-4" />
        ) : (
          <Zap className="h-4 w-4" />
        )}
      </div>

      <div className="min-w-0">
        <p className={`text-[13px] font-medium ${ok ? "text-good" : "text-brick"}`}>
          {message.content}
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-faint">
          {message.data?.action && (
            <span className="font-mono text-muted">{message.data.action}</span>
          )}
          {message.data?.execution_id !== undefined && (
            <Link
              href={`/dashboard/executions/${message.data.execution_id}`}
              className="link"
            >
              Voir l&apos;exécution #{message.data.execution_id}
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
            <span className="font-mono text-brick">{message.data.error}</span>
          )}
        </div>
      </div>
    </div>
  );
}

function Bubble({ message }: { message: AssistantMessage }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex items-start gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius)] border ${
          isUser
            ? "border-rule-strong bg-raised text-muted"
            : "border-signal-text/30 bg-surface text-signal-text"
        }`}
      >
        {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      </div>

      <div className={`max-w-[85%] ${isUser ? "text-right" : ""}`}>
        <div
          className={`whitespace-pre-wrap rounded-[var(--radius)] border px-4 py-3 text-[13px] leading-relaxed ${
            isUser
              ? "border-rule-strong bg-raised text-paper"
              : message.error
                ? "border-brick/40 bg-brick/5 text-brick"
                : "border-rule bg-surface text-paper"
          }`}
        >
          {message.content}
        </div>
        {!isUser && (
          <p className="mt-1 font-mono text-[11px] text-faint">
            {message.transport ? `${message.transport} · ` : ""}
            {message.duration_ms !== null
              ? formatDuration(message.duration_ms)
              : ""}
          </p>
        )}
      </div>
    </div>
  );
}
