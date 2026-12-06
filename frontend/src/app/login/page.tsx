"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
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

  const pillars: [string, string, string][] = [
    ["01", "Version épinglée", "Chaque run conserve la topologie exacte qui l'a produit."],
    ["02", "Première divergence", "Identifiez immédiatement l'étape et l'erreur brute qui casse le flux."],
    ["03", "Rejeu ciblé", "Reprenez une exécution interrompue sans la réécrire."],
  ];

  return (
    <div className="grid min-h-screen bg-transparent text-paper md:grid-cols-[1.15fr_460px]">
      <div className="relative hidden flex-col justify-between border-r border-rule-strong bg-ground/60 px-14 py-12 md:flex">
        <div className="flex items-center gap-3">
          <span className="h-5 w-[4px] bg-signal shadow-[0_0_12px_rgba(255,212,0,0.8)]" />
          <span className="font-mono text-[12px] font-bold tracking-[0.32em] text-signal">
            WORKLESS
          </span>
        </div>

        <div className="max-w-[34rem]">
          <p className="kicker-gold mb-3">Auto-hébergé · Votre infrastructure</p>
          <h1 className="text-[42px] font-bold uppercase leading-[1.03] tracking-[-0.03em] text-paper">
            Le moteur qui sait ce qu&apos;il a{" "}
            <span className="text-signal">exécuté.</span>
          </h1>
          <p className="mt-5 max-w-[29rem] text-[14.5px] leading-relaxed text-muted">
            Orchestrez vos workflows, tracez chaque étape et rejouez les runs
            interrompus depuis le point exact de divergence.
          </p>

          <ol className="mt-10 space-y-2">
            {pillars.map(([num, title, note]) => (
              <li
                key={num}
                className="flex items-start gap-4 rounded-[var(--radius)] border border-rule-strong bg-surface/85 px-4 py-3.5"
              >
                <span className="num-glow-gold mt-0.5 text-[12px]">{num}</span>
                <div>
                  <p className="text-[13.5px] font-semibold text-paper">{title}</p>
                  <p className="mt-0.5 text-[12.5px] text-muted">{note}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-faint">
          Workless · Moteur d&apos;exécution de workflows
        </p>
      </div>

      <div className="flex items-center justify-center px-6 py-12 sm:px-10">
        <div className="panel w-full max-w-[370px] border-t-2 border-t-signal p-7 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
          <p className="kicker-gold">Session</p>
          <h2 className="mt-2 text-[22px] font-bold uppercase tracking-tight text-paper">
            Ouvrir l&apos;accès
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Connectez-vous à votre espace Workless.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label className="eyebrow mb-2 block" htmlFor="email">
                Adresse email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="vous@exemple.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div>
              <label className="eyebrow mb-2 block" htmlFor="password">
                Mot de passe
              </label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-[var(--radius)] border border-brick/50 bg-brick/10 px-3 py-2 font-mono text-[12px] text-brick"
              >
                {error}
              </p>
            )}

            <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full">
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Se connecter"
              )}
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
