"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  Workflow,
  PlayCircle,
  Cable,
  BarChart3,
  Home,
  Clock,
  Activity,
  UserCheck,
  LogOut,
  Loader2,
  Bot,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authApi } from "@/lib/api";
import { clearToken } from "@/lib/auth";
import { useCurrentUser } from "@/lib/use-current-user";

/**
 * The shell is an index, not a menu: numbered sections on a rail.
 *
 * On a desk the rail behaves like niri's: a gold thread at the edge of the
 * screen, and the index slides over the page when the pointer reaches it. The
 * page is never pushed — the wall stays where it is, which is the whole point
 * of having one.
 */
const navItems = [
  { href: "/dashboard", label: "Tableau", icon: Home, section: "sommaire" },
  { href: "/dashboard/assistant", label: "Assistant", icon: Bot, section: "sommaire" },
  { href: "/dashboard/workflows", label: "Workflows", icon: Workflow, section: "moteur" },
  { href: "/dashboard/executions", label: "Exécutions", icon: PlayCircle, section: "moteur" },
  { href: "/dashboard/approvals", label: "Approvals", icon: UserCheck, section: "moteur" },
  { href: "/dashboard/schedules", label: "Schedules", icon: Clock, section: "moteur" },
  { href: "/dashboard/integrations", label: "Intégrations", icon: Cable, section: "système" },
  { href: "/dashboard/queue", label: "Queue", icon: Activity, section: "système" },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3, section: "système" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  // The rail is open by gesture, not by hover: once out, it survives the
  // pointer drifting past it. It only closes when the pointer has left it by
  // more than a third of its width — a hand that brushes an edge is not a
  // decision to close anything.
  const [railOpen, setRailOpen] = useState(false);
  const railRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!railOpen) return;

    const onMove = (event: PointerEvent) => {
      const rail = railRef.current;
      if (!rail) return;
      const box = rail.getBoundingClientRect();
      const beyond = event.clientX - box.right;
      if (beyond > box.width / 3) setRailOpen(false);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRailOpen(false);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKey);
    };
  }, [railOpen]);

  // No token means /auth/me answers 401: the API client clears it and redirects,
  // so this component only has to wait for a user before rendering the shell.
  const { data: me, isLoading, isError } = useCurrentUser();
  const user = me?.data;
  const ready = !isLoading && Boolean(user);

  useEffect(() => {
    if (isError) {
      clearToken();
      router.replace("/login");
    }
  }, [isError, router]);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // The token may already be gone server-side; the local one goes anyway.
    } finally {
      clearToken();
      router.replace("/login");
    }
  };

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-ground text-muted">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="relative flex h-screen flex-col text-paper md:flex-row">
      {/* The trigger sits *inside* the edge, not on it: the first pixels of
          the screen belong to the compositor (niri's own edge gestures), and a
          panel that fights the window manager is a panel that opens by
          accident. Reach past the thread, and the index comes out. */}
      <div
        aria-hidden
        onPointerEnter={() => setRailOpen(true)}
        className="fixed left-[10px] top-0 z-30 hidden h-screen w-[34px] md:block"
      />

      {/* A rail on a desk, a scrollable index strip on a phone. */}
      <aside
        ref={railRef}
        aria-label="Index des sections"
        onPointerEnter={() => setRailOpen(true)}
        onFocusCapture={() => setRailOpen(true)}
        className={cn(
          "relative z-20 flex shrink-0 overflow-x-auto border-b border-rule bg-surface/95 backdrop-blur-sm",
          "transition-transform duration-300 ease-out",
          // niri: seven pixels visible, the rest waits for the pointer
          // the thread sits where the trigger is: a handle at 17px, not a sliver at the edge
          "md:fixed md:left-0 md:top-0 md:z-40 md:h-screen md:w-[236px]",
          "md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-b-0 md:border-r md:border-r-signal/50",
          "md:shadow-[8px_0_44px_-26px_rgba(255,212,0,.8)]",
          railOpen ? "md:translate-x-0" : "md:-translate-x-[calc(100%-17px)]"
        )}
      >
        {/* The one place the product says its name */}
        <div className="hidden shrink-0 border-rule px-5 py-5 md:block md:border-b">
          <Link href="/dashboard" className="block">
            <span className="text-[20px] font-extrabold uppercase leading-none tracking-tight text-paper">
              Workless
            </span>
            <span className="eyebrow mt-2 block">moteur de workflows</span>
          </Link>
        </div>

        <nav className="flex flex-1 items-stretch md:block md:overflow-y-auto md:py-3">
          {navItems.map((item, index) => {
            const isActive =
              pathname === item.href || pathname.startsWith(item.href + "/");
            // The group title is printed once: on the first item of a new section.
            const startsSection = index === 0 || navItems[index - 1].section !== item.section;

            return (
              <div key={item.href}>
                {startsSection && (
                  <p className="eyebrow hidden px-5 pt-4 pb-2 md:block">{item.section}</p>
                )}
                <Link
                  href={item.href}
                  className={cn(
                    "relative flex shrink-0 items-center gap-3 py-2 pr-4 pl-4 text-sm transition-colors md:pl-5",
                    isActive ? "text-paper" : "text-muted hover:text-paper"
                  )}
                >
                  {/* The only colour in the rail: a 2px gold bar on the current section */}
                  <span
                    aria-hidden
                    className={cn(
                      "absolute left-0 top-0 h-full w-[2px]",
                      isActive ? "bg-signal" : "bg-transparent"
                    )}
                  />
                  <span className="font-mono text-[11px] tabular-nums text-faint">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <item.icon className="h-[15px] w-[15px] shrink-0 opacity-70" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </div>
            );
          })}
        </nav>

        {/* Account: initials in a square, the way a ledger signs a page */}
        <div className="hidden border-t border-rule px-4 py-3 md:block">
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center border border-rule-strong font-mono text-[12px] text-paper">
              {user?.name?.charAt(0)?.toUpperCase() ?? "?"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] leading-tight text-paper">
                {user?.name ?? "Compte"}
              </p>
              <p className="truncate font-mono text-[11px] text-faint">
                {user?.email ?? ""}
              </p>
            </div>
            <button
              onClick={handleLogout}
              title="Se déconnecter"
              aria-label="Se déconnecter"
              className="text-faint transition-colors hover:text-brick"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* The page sits on smoked obsidian: the wall reads through it as texture
          and stays unmistakable around the edges. */}
      {/* The rail keeps eighteen pixels of itself on screen when retracted;
          the page is inset by exactly that, so nothing ever lives under it. */}
      <main className="relative z-10 flex-1 overflow-auto md:pl-[18px]">
        {children}
      </main>
    </div>
  );
}
