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
          : "Connexion impossible."
      );
      setPending(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-6 py-12 text-paper">
      <div className="panel w-full max-w-[380px] border-t-2 border-t-signal p-8 shadow-[0_28px_70px_rgba(0,0,0,0.88)]">
        <div className="flex items-center gap-2.5">
          <span className="h-4 w-[3px] bg-signal shadow-[0_0_10px_rgba(255,212,0,0.8)]" />
          <span className="font-mono text-[11px] font-bold tracking-[0.3em] text-signal">
            WORKLESS
          </span>
        </div>

        <h1 className="mt-5 text-[24px] font-bold uppercase tracking-tight text-paper">
          Connexion
        </h1>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="eyebrow mb-2 block" htmlFor="email">
              Email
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
            S&apos;inscrire
          </Link>
        </p>
      </div>
    </div>
  );
}
