"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assistantApi, ApiError } from "@/lib/api";
import type { AssistantMessage } from "@/types";
import { Button } from "@/components/ui/button";
import { Bot, CornerDownLeft, Loader2, Send, Trash2, User } from "lucide-react";
import { toast } from "sonner";

/**
 * The Assistant section: the agent, with this workspace in front of it.
 *
 * The backend builds the prompt (workspace, workflows, recent runs, history) and
 * keeps the conversation; this page is a surface, not a brain. It says so when
 * the instance has the feature off, instead of failing silently on send.
 */
export default function AssistantPage() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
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
          : "Erreur: " + err.message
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
    "Quelles étapes échouent le plus souvent ?",
  ];

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-zinc-100">
            <Bot className="h-5 w-5 text-violet-400" />
            Assistant
          </h1>
          <p className="text-sm text-zinc-500">
            Hermes, branché sur ce workspace — il lit les workflows et les exécutions, il ne
            modifie rien.
          </p>
        </div>
        {messages.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="text-zinc-400 hover:text-red-400"
            onClick={() => clear.mutate()}
            disabled={clear.isPending}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Effacer
          </Button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Chargement…
          </div>
        )}

        {isError && (
          <p className="text-sm text-red-400">
            Impossible de charger la conversation : {error?.message}
          </p>
        )}

        {!isLoading && !enabled && (
          <div className="max-w-2xl rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
            <p className="text-sm text-amber-200">
              L&apos;Assistant est désactivé sur cette instance.
            </p>
            <p className="mt-2 text-sm text-zinc-400">
              Il faut le binaire de l&apos;agent (ou un endpoint compatible) et deux variables :
            </p>
            <pre className="mt-2 rounded bg-zinc-900 px-3 py-2 text-xs text-zinc-300">
              {`WORKLESS_AGENT_ENABLED=true
WORKLESS_ASSISTANT_ENABLED=true
WORKLESS_AGENT_BINARY=hermes   # ou "php wrapper.php"`}
            </pre>
            <p className="mt-2 text-xs text-zinc-500">
              Dans le conteneur Docker, utilisez le transport HTTP :{" "}
              <span className="font-mono">WORKLESS_AGENT_BINARY</span> n&apos;y existe pas.
            </p>
          </div>
        )}

        {messages.length === 0 && enabled && (
          <div className="max-w-2xl">
            <p className="text-sm text-zinc-400">
              Pose une question sur ce workspace. L&apos;agent reçoit ses workflows, ses cinq
              dernières exécutions et leur erreur, sans que tu aies à copier quoi que ce soit.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => send.mutate(suggestion)}
                  className="rounded-full border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:border-violet-500/60 hover:text-zinc-100"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mx-auto max-w-3xl space-y-4">
          {messages.map((message) => (
            <Bubble key={message.id} message={message} />
          ))}

          {send.isPending && (
            <div className="flex items-start gap-3">
              <div className="mt-1 flex h-7 w-7 items-center justify-center rounded-md bg-violet-500/15">
                <Bot className="h-4 w-4 text-violet-400" />
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                L&apos;agent réfléchit…
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-zinc-800 px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            className="min-h-[44px] flex-1 resize-y rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-violet-500 disabled:opacity-50"
            placeholder={
              enabled ? "Écris ta question… (Entrée pour envoyer)" : "Assistant désactivé"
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
          <Button onClick={submit} disabled={!enabled || send.isPending || draft.trim() === ""}>
            {send.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="ml-2 hidden sm:inline">Envoyer</span>
          </Button>
        </div>
        <p className="mx-auto mt-2 flex max-w-3xl items-center gap-1 text-xs text-zinc-600">
          <CornerDownLeft className="h-3 w-3" />
          Entrée envoie, Maj+Entrée revient à la ligne.
        </p>
      </div>
    </div>
  );
}

function Bubble({ message }: { message: AssistantMessage }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex items-start gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <div
        className={`mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
          isUser ? "bg-zinc-800" : "bg-violet-500/15"
        }`}
      >
        {isUser ? (
          <User className="h-4 w-4 text-zinc-400" />
        ) : (
          <Bot className="h-4 w-4 text-violet-400" />
        )}
      </div>

      <div className={`max-w-[85%] ${isUser ? "text-right" : ""}`}>
        <div
          className={`whitespace-pre-wrap rounded-lg border px-4 py-3 text-sm leading-relaxed ${
            isUser
              ? "border-zinc-700 bg-zinc-800 text-zinc-100"
              : message.error
                ? "border-red-500/40 bg-red-500/5 text-red-200"
                : "border-zinc-800 bg-zinc-900 text-zinc-200"
          }`}
        >
          {message.content}
        </div>
        {!isUser && (
          <p className="mt-1 text-[11px] text-zinc-600">
            {message.transport ? `${message.transport} · ` : ""}
            {message.duration_ms !== null ? `${(message.duration_ms / 1000).toFixed(1)} s` : ""}
          </p>
        )}
      </div>
    </div>
  );
}
