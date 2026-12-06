"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, GitBranch, AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, authApi } from "@/lib/api";
import { setToken } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const response = await authApi.login(email, password);
      setToken(response.data.token);
      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Email ou mot de passe incorrect."
          : "Connexion impossible. Vérifiez que l'API répond."
      );
      setPending(false);
    }
  };

  const pillars = [
    {
      icon: GitBranch,
      title: "Version épinglée",
      note: "Chaque run conserve la topologie exacte qui l'a produit.",
    },
    {
      icon: AlertTriangle,
      title: "Première divergence",
      note: "Identifiez immédiatement l'étape et la cause d'un échec.",
    },
    {
      icon: RotateCcw,
      title: "Rejeu ciblé",
      note: "Relancez une exécution depuis l'étape qui a interrompu le flux.",
    },
  ];

  return (
    <div className="grid min-h-screen bg-ground text-paper md:grid-cols-[1.1fr_460px]">
      <div className="hidden flex-col justify-between border-r border-rule px-14 py-12 md:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius)] bg-paper font-mono text-[13px] font-semibold text-ground">
            W
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-paper">
            Workless
          </span>
        </div>

        <div className="max-w-[32rem]">
          <p className="eyebrow mb-3 text-signal-text">Auto-hébergé</p>
          <h1 className="text-[40px] font-semibold leading-[1.1] tracking-[-0.03em] text-paper">
            Le moteur qui sait exactement ce qu&apos;il a exécuté.
          </h1>
          <p className="mt-4 max-w-[28rem] text-[15px] leading-relaxed text-muted">
            Orchestrez vos workflows, inspectez chaque étape et reprenez les runs
            interrompus sans perdre le contexte.
          </p>

          <div className="mt-10 divide-y divide-rule border-y border-rule">
            {pillars.map((item) => (
              <div key={item.title} className="flex items-start gap-3.5 py-4">
                <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-signal-text" />
                <div>
                  <p className="text-[14px] font-medium text-paper">{item.title}</p>
                  <p className="mt-0.5 text-[13px] text-muted">{item.note}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="font-mono text-[11px] text-faint">
          Workless · Moteur d&apos;exécution de workflows
        </p>
      </div>

      <div className="flex items-center justify-center px-6 py-12 sm:px-10">
        <div className="panel w-full max-w-[360px] p-7">
          <p className="eyebrow">Session</p>
          <h2 className="mt-2 text-[22px] font-semibold tracking-tight text-paper">
            Connexion
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Accédez à votre espace de travail.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-muted" htmlFor="email">
                Adresse email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="vous@exemple.com"
                className="bg-inset border-rule-strong"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-muted" htmlFor="password">
                Mot de passe
              </label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                className="bg-inset border-rule-strong"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-[var(--radius)] border border-brick/30 bg-brick/10 px-3 py-2 text-[13px] text-brick"
              >
                {error}
              </p>
            )}

            <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Se connecter"}
            </Button>
          </form>

          <p className="mt-6 border-t border-rule pt-4 text-[13px] text-muted">
            Pas encore de compte ?{" "}
            <Link href="/register" className="link font-medium">
              Créer un compte
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
