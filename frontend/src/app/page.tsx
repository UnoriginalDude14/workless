import Link from "next/link";
import { Workflow, ExternalLink } from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-ground flex flex-col">
      {/* Nav */}
      <header className="border-b border-rule">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center bg-signal">
              <Workflow className="h-4 w-4 text-paper" />
            </div>
            <span className="font-bold text-paper">Workless</span>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="text-sm text-muted hover:text-paper transition-colors"
            >
              Connexion
            </Link>
            <Link
              href="/register"
              className="text-sm bg-signal hover:bg-signal text-paper px-4 py-1.5 rounded-none transition-colors"
            >
              Démarrer
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 flex items-center justify-center">
        <div className="max-w-2xl mx-auto px-4 text-center">
          <div className="inline-flex items-center gap-2 rounded-none border border-rule bg-surface px-3 py-1 text-xs text-muted mb-6">
            🔥 Open-source · Self-hosted · MIT
          </div>
          <h1 className="text-5xl font-bold tracking-tight text-paper mb-4">
            L&apos;automatisation,<br />
            <span className="text-signal-text">sans limites</span>
          </h1>
          <p className="text-lg text-muted mb-8 max-w-lg mx-auto">
            Créez des workflows visuels, connectez vos services, automatisez
            tout. 100% open-source, self-hosted, extensible par plugins.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link
              href="/register"
              className="bg-signal hover:bg-signal text-paper px-6 py-3 rounded-none font-medium transition-colors"
            >
              Démarrer gratuitement
            </Link>
            <a
              href="https://github.com/iruzen-dono/workless"
              target="_blank"
              className="flex items-center gap-2 border border-rule hover:bg-surface text-paper px-6 py-3 rounded-none font-medium transition-colors"
            >
              <ExternalLink className="h-5 w-5" />
              GitHub
            </a>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-rule py-6">
        <p className="text-center text-xs text-faint">
          Workless — MIT License
        </p>
      </footer>
    </div>
  );
}
