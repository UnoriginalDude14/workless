"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assistantApi, ApiError } from "@/lib/api";
import type { AssistantMessage } from "@/types";
import { Button } from "@/components/ui/button";
import { Masthead } from "@/components/shell/masthead";
import Link from "next/link";
import { Bot, CheckCircle2, CornerDownLeft, Loader2, Send, Trash2, User, Zap } from "lucide-react";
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
  // Clearing deletes the whole thread: one click is not enough.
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
    "Lance le premier workflow et dis-moi ce qui se passe.",
  ];

  return (
    <div className="flex h-full flex-col">
      <Masthead
        title="Assistant"
        description="Hermes, branché sur ce workspace : il lit les workflows et les exécutions, il ne modifie rien."
        meta={
          messages.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear && (
              <Button variant="ghost" size="sm" className="text-muted" onClick={() => setConfirmClear(false)}>
                Annuler
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className={confirmClear ? "text-brick hover:text-brick" : "text-muted hover:text-brick"}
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
              <Trash2 className="mr-2 h-4 w-4" />
              {confirmClear ? "Confirmer l'effacement" : "Effacer"}
            </Button>
          </div>
          )
        }
      />

      <div className="flex-1 overflow-y-auto px-6 py-6">
        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-faint">
            <Loader2 className="h-4 w-4 animate-spin" />
            Chargement…
          </div>
        )}

        {isError && (
          <p className="text-sm text-brick">
            Impossible de charger la conversation : {error?.message}
          </p>
        )}

        {!isLoading && !enabled && (
          <div className="max-w-2xl rounded-none border border-ochre/40 bg-ochre/10 p-4">
            <p className="text-sm text-ochre">
              L&apos;Assistant est désactivé sur cette instance.
            </p>
            <p className="mt-2 text-sm text-muted">
              Il faut le binaire de l&apos;agent (ou un endpoint compatible) et deux variables :
            </p>
            <pre className="mt-2 bg-surface px-3 py-2 text-xs text-paper">
              {`WORKLESS_AGENT_ENABLED=true
WORKLESS_ASSISTANT_ENABLED=true
WORKLESS_AGENT_BINARY=hermes   # ou "php wrapper.php"`}
            </pre>
            <p className="mt-2 text-xs text-faint">
              Dans le conteneur Docker, utilisez le transport HTTP :{" "}
              <span className="font-mono">WORKLESS_AGENT_BINARY</span> n&apos;y existe pas.
            </p>
          </div>
        )}

        {messages.length === 0 && enabled && (
          <div className="max-w-2xl">
            <p className="text-sm text-muted">
              Pose une question sur ce workspace. L&apos;agent reçoit ses workflows, ses cinq
              dernières exécutions et leur erreur, sans que tu aies à copier quoi que ce soit.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => send.mutate(suggestion)}
                  className="rounded-none border border-rule-strong px-3 py-1.5 text-xs text-paper hover:border-signal/60 hover:text-paper"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* A conversation is a workflow: every message is a node, every reply
            is the next one down, and the link between them is gold with what
            travels on it in green. Reading a thread is reading a graph. */}
        <div className="mx-auto max-w-3xl">
          {messages.map((message, index) => (
            <div key={message.id}>
              {index > 0 && <span className="msg-link" aria-hidden />}
              {message.role === "action" ? (
                <ActionCard message={message} />
              ) : (
                <MessageNode message={message} />
              )}
            </div>
          ))}

          {send.isPending && (
            <div>
              <span className="msg-link" aria-hidden />
              <div className="flex items-center gap-3 border-2 border-signal/40 bg-surface px-4 py-3">
                <Loader2 className="h-4 w-4 animate-spin text-signal-text" />
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-signal-text">
                  l&apos;agent compose…
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* An empty page is a dead end. The page says how to plug something
            else in, with the real endpoints this instance serves. */}
        <div className="mx-auto mt-10 max-w-3xl">
          <AgentBridge />
        </div>
      </div>

      <div className="border-t border-rule px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            className="min-h-[44px] flex-1 resize-y rounded-none border border-rule-strong bg-surface px-3 py-2 text-sm text-paper placeholder:text-faint focus:outline-none focus:ring-1 focus:border-signal disabled:opacity-50"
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
        <p className="mx-auto mt-2 flex max-w-3xl items-center gap-1 text-xs text-faint">
          <CornerDownLeft className="h-3 w-3" />
          Entrée envoie, Maj+Entrée revient à la ligne.
        </p>
      </div>
    </div>
  );
}

/**
 * What Workless did, not what the agent said it would do.
 *
 * The card is rendered from the stored outcome (`data`), so a run that started
 * shows its id and a link, and a refusal shows why — the conversation cannot be
 * more optimistic than the database.
 */
function ActionCard({ message }: { message: AssistantMessage }) {
  const ok = message.data?.ok === true;

  return (
    <div
      className={`flex items-start gap-3 rounded-none border px-4 py-3 ${
        ok ? "border-ok/30 bg-ok/8" : "border-brick/40 bg-brick/8"
      }`}
    >
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-none ${
          ok ? "bg-ok/15" : "bg-brick/12"
        }`}
      >
        {ok ? (
          <CheckCircle2 className="h-4 w-4 text-ok" />
        ) : (
          <Zap className="h-4 w-4 text-brick" />
        )}
      </div>

      <div className="min-w-0">
        <p className={`text-sm ${ok ? "text-ok" : "text-brick"}`}>{message.content}</p>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
          {message.data?.action && (
            <span className="font-mono text-muted">{message.data.action}</span>
          )}
          {message.data?.execution_id !== undefined && (
            <Link
              href={`/dashboard/executions/${message.data.execution_id}`}
              className="text-paper underline decoration-signal-text underline-offset-2 hover:text-signal-text"
            >
              Voir l&apos;exécution #{message.data.execution_id}
            </Link>
          )}
          {message.data?.workflow_id !== undefined && (
            <Link
              href={`/dashboard/workflows/${message.data.workflow_id}`}
              className="text-paper underline decoration-signal-text underline-offset-2 hover:text-signal-text"
            >
              Workflow#{message.data.workflow_id}
            </Link>
          )}
          {message.data?.error && <span className="font-mono text-brick">{message.data.error}</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * One message, drawn as a node of the conversation graph.
 *
 * The shape is the builder's: a 2px frame, a mono header naming who is
 * speaking, the payload underneath. What was a bubble in someone else's
 * product is a step here, because that is what this page actually is — a
 * workflow being written one turn at a time.
 */
function MessageNode({ message }: { message: AssistantMessage }) {
  const isUser = message.role === "user";
  const failed = !isUser && Boolean(message.error);

  return (
    <article
      className="border-2 bg-surface"
      style={{
        borderColor: failed
          ? "var(--color-brick)"
          : isUser
            ? "var(--color-rule-strong)"
            : "var(--color-signal)",
      }}
    >
      <header
        className="flex items-center justify-between gap-3 border-b px-4 py-2"
        style={{
          borderColor: failed
            ? "color-mix(in srgb, var(--color-brick) 55%, transparent)"
            : isUser
              ? "var(--color-rule)"
              : "color-mix(in srgb, var(--color-signal) 45%, transparent)",
        }}
      >
        <span
          className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em]"
          style={{
            color: failed
              ? "var(--color-brick)"
              : isUser
                ? "var(--color-muted)"
                : "var(--color-signal-text)",
          }}
        >
          {isUser ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
          {isUser ? "vous" : "assistant"}
        </span>
        <span className="font-mono text-[10px] text-faint">
          {message.transport ?? ""}
          {message.duration_ms !== null && message.duration_ms !== undefined
            ? `${message.transport ? " · " : ""}${(message.duration_ms / 1000).toFixed(1)} s`
            : ""}
        </span>
      </header>

      <div
        className={`whitespace-pre-wrap px-4 py-3 text-[14px] leading-relaxed ${
          failed ? "text-brick" : "text-paper"
        }`}
      >
        {message.content}
      </div>
    </article>
  );
}

/**
 * How to reach this workspace from an agent that is not this page.
 *
 * Three routes, each one a thing the API already serves -- a bearer token on
 * the assistant endpoint, a webhook token to start a workflow, or the browser
 * you are in. No invented endpoints, no placeholder that would 404: the host is
 * the one serving this page, and the token field is the only blank.
 */
function AgentBridge() {
  const [copied, setCopied] = useState<string | null>(null);
  // The host that serves this page, read after mount: `window` does not exist
  // while the server renders, and a snippet built from undefined is a lie.
  const [apiBase, setApiBase] = useState(
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"
  );

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_API_URL) return;
    setApiBase(`${window.location.origin}/api`);
  }, []);

  const snippets: { id: string; title: string; note: string; code: string }[] = [
    {
      id: "assistant",
      title: "Un agent qui parle à cet assistant",
      note: "N'importe quel client qui sait faire un POST — Hermes, un script, un autre agent.",
      code: `curl -X POST ${apiBase}/assistant/messages \\
  -H "Authorization: Bearer <VOTRE_JETON>" \\
  -H "Content-Type: application/json" \\
  -d '{"content": "Quel workflow a échoué aujourd'hui ?"}'`,
    },
    {
      id: "webhook",
      title: "Un agent qui déclenche un workflow",
      note: "Le jeton du webhook se trouve dans le panneau du nœud déclencheur.",
      code: `curl -X POST ${apiBase}/webhook/<TOKEN_DU_WEBHOOK> \\
  -H "Content-Type: application/json" \\
  -d '{"source": "mon-agent"}'`,
    },
    {
      id: "token",
      title: "Obtenir un jeton",
      note: "Le jeton rendu ici est le seul moment où il est lisible.",
      code: `curl -X POST ${apiBase}/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"email": "vous@exemple.fr", "password": "..."}'`,
    },
  ];

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      toast.success("Copié.");
      setTimeout(() => setCopied(null), 1600);
    } catch {
      toast.error("Copie refusée par le navigateur.");
    }
  };

  return (
    <details className="border-2 border-signal/40 bg-surface px-4 py-3">
      <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-[0.16em] text-signal-text">
        brancher un agent
      </summary>
      <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-muted">
        Cet assistant vit dans l&apos;instance : tout ce qui peut faire une requête HTTP peut
        lui parler. Trois points d&apos;entrée, tous déjà servis par cette API.
      </p>

      <div className="mt-4 space-y-4">
        {snippets.map((snippet) => (
          <div key={snippet.id} className="border border-rule">
            <div className="flex items-start justify-between gap-3 border-b border-rule px-3 py-2">
              <div>
                <p className="text-[13px] text-paper">{snippet.title}</p>
                <p className="mt-0.5 text-[12px] text-faint">{snippet.note}</p>
              </div>
              <button
                type="button"
                onClick={() => copy(snippet.id, snippet.code)}
                className="shrink-0 border border-rule-strong px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted transition-colors hover:border-signal hover:text-signal-text"
              >
                {copied === snippet.id ? "copié" : "copier"}
              </button>
            </div>
            <pre className="overflow-x-auto px-3 py-3 font-mono text-[12px] leading-relaxed text-paper">
              {snippet.code}
            </pre>
          </div>
        ))}
      </div>

      <p className="mt-3 text-[12px] text-faint">
        Une limite à connaître : six messages par minute et par utilisateur, pour laisser à
        l&apos;agent le temps de répondre.
      </p>
    </details>
  );
}
