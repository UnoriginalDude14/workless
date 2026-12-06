"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Workflow, Bot, Cable } from "lucide-react";
import { executionsApi, workflowsApi } from "@/lib/api";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import { ExecutionStatus } from "@/components/execution-status";
import { formatAgo, formatDuration, formatTime } from "@/lib/format";

export default function DashboardPage() {
  const workflows = useQuery({
    queryKey: ["workflows", "dashboard"],
    queryFn: () => workflowsApi.list(),
  });

  const executions = useQuery({
    queryKey: ["executions", "dashboard"],
    queryFn: () => executionsApi.all({ per_page: "100" }),
  });

  const runs = executions.data?.data ?? [];
  const total = executions.data?.total ?? 0;
  const finished = runs.filter((run) =>
    ["completed", "completed_with_errors", "failed"].includes(run.status)
  );
  const succeeded = runs.filter((run) => run.status === "completed").length;
  const successRateNum = finished.length
    ? Math.round((succeeded / finished.length) * 100)
    : null;
  const successRate = successRateNum !== null ? `${successRateNum} %` : "—";

  const durations = runs
    .map((run) => run.duration_ms)
    .filter((value): value is number => typeof value === "number")
    .sort((a, b) => a - b);
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : null;

  const recent = runs.slice(0, 10);

  const figures = [
    {
      label: "Workflows",
      value: String(workflows.data?.data?.length ?? "—"),
      note: "définitions dans cet espace",
      tone: "text-paper",
    },
    {
      label: "Exécutions",
      value: String(total),
      note: "total enregistré",
      tone: "text-paper",
    },
    {
      label: "Taux de succès",
      value: successRate,
      note: `${finished.length} derniers runs terminés`,
      tone:
        successRateNum === null
          ? "text-paper"
          : successRateNum >= 90
            ? "text-good"
            : successRateNum < 70
              ? "text-brick"
              : "text-ochre",
    },
    {
      label: "Durée médiane",
      value: formatDuration(median),
      note: `${durations.length} runs mesurés`,
      tone: "text-paper",
    },
  ];

  const shortcuts = [
    {
      icon: Workflow,
      title: "Créer un workflow",
      note: "Assembler des étapes et lancer un premier test",
      href: "/dashboard/workflows",
    },
    {
      icon: Bot,
      title: "Ouvrir l'assistant",
      note: "Interroger l'état réel de l'instance",
      href: "/dashboard/assistant",
    },
    {
      icon: Cable,
      title: "Configurer une intégration",
      note: "Connecter SMTP, Discord, Telegram ou HTTP",
      href: "/dashboard/integrations",
    },
  ];

  return (
    <div>
      <Masthead
        title="Dashboard"
        description="Activité récente du moteur, taux de réussite et accès direct aux dernières exécutions."
        meta={
          <>
            <MetaItem label="Workflows" value={workflows.data?.data?.length ?? "—"} />
            <MetaItem label="Exécutions" value={total} />
            <MetaItem label="Mis à jour" value={formatTime(new Date().toISOString())} />
          </>
        }
      />

      {/* Precision hairline 4-column metric bar */}
      <section className="grid grid-cols-1 gap-px border-b border-rule bg-rule sm:grid-cols-2 xl:grid-cols-4">
        {figures.map((stat) => (
          <div key={stat.label} className="bg-ground px-6 py-5">
            <p className="eyebrow">{stat.label}</p>
            <p className={`numeral mt-2.5 text-[30px] font-semibold leading-none ${stat.tone}`}>
              {stat.value}
            </p>
            <p className="mt-2 text-[12px] text-faint">{stat.note}</p>
          </div>
        ))}
      </section>

      {/* Main split: recent executions ledger + quick navigation */}
      <section className="grid grid-cols-1 xl:grid-cols-[1fr_320px]">
        <div className="border-b border-rule xl:border-b-0 xl:border-r">
          <div className="flex items-center justify-between border-b border-rule px-6 py-4">
            <h2 className="text-[16px] font-semibold text-paper">
              Dernières exécutions
            </h2>
            <Link
              href="/dashboard/executions"
              className="link font-mono text-[12px]"
            >
              Tout voir
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="ledger">
              <thead>
                <tr>
                  <th className="w-16">#</th>
                  <th>Workflow</th>
                  <th>Statut</th>
                  <th className="text-right">Durée</th>
                  <th className="text-right">Quand</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((run) => {
                  const rowState =
                    run.status === "failed"
                      ? "is-failed"
                      : run.status === "completed"
                        ? "is-success"
                        : "";
                  return (
                    <tr key={run.id} className={rowState}>
                      <td className="numeral text-[12px] text-faint">
                        <Link
                          href={`/dashboard/executions/${run.id}`}
                          className="hover:text-paper"
                        >
                          #{run.id}
                        </Link>
                      </td>
                      <td className="max-w-[22rem] truncate font-medium text-paper">
                        <Link
                          href={`/dashboard/executions/${run.id}`}
                          className="hover:text-signal-text"
                        >
                          {run.workflow?.name ?? `Workflow #${run.workflow_id}`}
                        </Link>
                      </td>
                      <td>
                        <ExecutionStatus status={run.status} />
                      </td>
                      <td className="numeral text-right text-[12px] text-muted">
                        {formatDuration(run.duration_ms)}
                      </td>
                      <td className="numeral text-right text-[12px] text-faint">
                        {formatAgo(run.started_at ?? run.created_at)}
                      </td>
                    </tr>
                  );
                })}
                {!recent.length && (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-[13px] text-faint">
                      {executions.isLoading
                        ? "Chargement des exécutions…"
                        : "Aucune exécution enregistrée pour le moment."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="px-6 py-5">
          <p className="eyebrow">Accès rapide</p>
          <ul className="mt-3 divide-y divide-rule border-t border-b border-rule">
            {shortcuts.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="group flex items-start justify-between gap-3 py-3.5 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-faint transition-colors group-hover:text-signal-text" />
                    <span>
                      <span className="block text-[13px] font-medium text-paper group-hover:text-signal-text">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-[12px] text-muted">
                        {item.note}
                      </span>
                    </span>
                  </div>
                  <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-faint transition-colors group-hover:text-signal-text" />
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </section>
    </div>
  );
}
