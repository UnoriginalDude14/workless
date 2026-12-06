"use client";

import { useState } from "react";
import { Mail, Globe, MessageCircle, ExternalLink, X, Check } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Masthead, MetaItem } from "@/components/shell/masthead";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { integrationsApi } from "@/lib/api";
import { useIsAdmin } from "@/lib/use-current-user";

interface IntegrationField {
  key: string;
  label: string;
  type: string;
  placeholder?: string;
}

const integrationDefs = [
  {
    type: "discord",
    label: "Discord",
    description: "Envoyer et recevoir des messages Discord via webhook",
    icon: MessageCircle,
    fields: [
      {
        key: "webhook_url",
        label: "Webhook URL",
        type: "text",
        placeholder: "https://discord.com/api/webhooks/...",
      },
    ],
  },
  {
    type: "telegram",
    label: "Telegram",
    description: "Bot Telegram pour alertes et notifications",
    icon: MessageCircle,
    fields: [
      {
        key: "bot_token",
        label: "Bot Token",
        type: "text",
        placeholder: "Votre token Telegram",
      },
      {
        key: "chat_id",
        label: "Chat ID",
        type: "text",
        placeholder: "@username ou -123456",
      },
    ],
  },
  {
    type: "slack",
    label: "Slack",
    description: "Notifications Slack via Incoming Webhook",
    icon: MessageCircle,
    fields: [
      {
        key: "webhook_url",
        label: "Webhook URL",
        type: "text",
        placeholder: "https://hooks.slack.com/services/...",
      },
    ],
  },
  {
    type: "smtp",
    label: "Email (SMTP)",
    description: "Serveur SMTP pour l'envoi d'emails",
    icon: Mail,
    fields: [
      { key: "host", label: "Hôte SMTP", type: "text", placeholder: "smtp.gmail.com" },
      { key: "port", label: "Port", type: "text", placeholder: "587" },
      { key: "username", label: "Utilisateur", type: "text", placeholder: "user@gmail.com" },
      { key: "password", label: "Mot de passe", type: "password", placeholder: "••••••••" },
    ],
  },
  {
    type: "http",
    label: "HTTP / Webhook",
    description: "Webhook entrant personnalisé",
    icon: Globe,
    fields: [{ key: "name", label: "Nom", type: "text", placeholder: "Mon webhook" }],
  },
];

export default function IntegrationsPage() {
  const queryClient = useQueryClient();
  const isAdmin = useIsAdmin();
  const [connectModal, setConnectModal] = useState<{
    type: string;
    label: string;
    fields: IntegrationField[];
    isConnected: boolean;
  } | null>(null);
  const [config, setConfig] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ["integrations"],
    queryFn: () => integrationsApi.list(),
  });

  const integrations = data?.data || [];

  const connectMutation = useMutation({
    mutationFn: () => {
      if (!connectModal) throw new Error("Aucune intégration sélectionnée");
      return integrationsApi.connect(connectModal.type, config);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["integrations"] });
      toast.success("Intégration enregistrée");
      setConnectModal(null);
      setConfig({});
    },
    onError: (err: Error) => {
      toast.error("Erreur : " + err.message);
    },
  });

  const openConnectModal = (
    def: (typeof integrationDefs)[0],
    isConnected: boolean
  ) => {
    setConnectModal({
      type: def.type,
      label: def.label,
      fields: def.fields,
      isConnected,
    });
    setConfig({});
  };

  const connectedTypes = integrations.map((i) => i.type);

  return (
    <div>
      <Masthead
        title="Intégrations"
        description="Connectez les services externes appelés par vos étapes de workflow."
        meta={
          <MetaItem
            label="Connectées"
            value={`${connectedTypes.length} / ${integrationDefs.length}`}
          />
        }
      />

      <div className="p-6 md:p-8">
        {isLoading ? (
          <div className="py-12 text-[13px] text-faint">Chargement…</div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {integrationDefs.map((def) => {
              const isConnected = connectedTypes.includes(def.type);
              const Icon = def.icon;
              return (
                <div
                  key={def.type}
                  className={`panel flex flex-col justify-between p-5 transition-colors hover:border-rule-strong ${
                    isConnected ? "border-good/30" : ""
                  }`}
                >
                  <div>
                    <div className="mb-4 flex items-start justify-between">
                      <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius)] border border-rule-strong bg-inset text-signal-text">
                        <Icon className="h-4 w-4" />
                      </div>
                      {isConnected ? (
                        <Badge
                          variant="outline"
                          className="gap-1 border-good/30 bg-good/10 font-mono text-[11px] text-good"
                        >
                          <Check className="h-3 w-3" />
                          Connecté
                        </Badge>
                      ) : (
                        <span className="font-mono text-[11px] text-faint">
                          Non configuré
                        </span>
                      )}
                    </div>
                    <h3 className="text-[15px] font-semibold text-paper">
                      {def.label}
                    </h3>
                    <p className="mt-1 text-[13px] text-muted">
                      {def.description}
                    </p>
                  </div>

                  <div className="mt-5">
                    <Button
                      variant={isConnected ? "outline" : "default"}
                      size="sm"
                      onClick={() => openConnectModal(def, isConnected)}
                      disabled={!isAdmin}
                      title={
                        isAdmin
                          ? undefined
                          : "Réservé aux administrateurs de l'espace"
                      }
                    >
                      {isConnected ? (
                        <>
                          <ExternalLink className="h-3.5 w-3.5" />
                          Reconfigurer
                        </>
                      ) : (
                        "Connecter"
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {connectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="panel w-full max-w-md p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold text-paper">
                {connectModal.isConnected ? "Reconfigurer" : "Connecter"}{" "}
                {connectModal.label}
              </h2>
              <button
                onClick={() => setConnectModal(null)}
                className="rounded-[var(--radius)] p-1 text-faint hover:bg-raised hover:text-paper"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4">
              {connectModal.fields.map((field) => (
                <div key={field.key}>
                  <label
                    className="mb-1.5 block text-[12px] font-medium text-muted"
                    htmlFor={`integration-${field.key}`}
                  >
                    {field.label}
                  </label>
                  <Input
                    id={`integration-${field.key}`}
                    type={field.type || "text"}
                    className="bg-inset border-rule-strong text-paper placeholder:text-faint"
                    placeholder={field.placeholder}
                    value={config[field.key] || ""}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                  />
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="ghost"
                  onClick={() => setConnectModal(null)}
                >
                  Annuler
                </Button>
                <Button
                  onClick={() => connectMutation.mutate()}
                  disabled={connectMutation.isPending}
                >
                  {connectMutation.isPending
                    ? "Enregistrement…"
                    : connectModal.isConnected
                      ? "Enregistrer"
                      : "Connecter"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
