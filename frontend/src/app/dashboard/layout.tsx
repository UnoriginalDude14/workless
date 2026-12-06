"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
  Pin,
  PinOff,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { authApi } from "@/lib/api";
import { clearToken } from "@/lib/auth";
import { useCurrentUser } from "@/lib/use-current-user";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: Home, section: "général", num: "01" },
  { href: "/dashboard/workflows", label: "Workflows", icon: Workflow, section: "moteur", num: "02" },
  { href: "/dashboard/executions", label: "Exécutions", icon: PlayCircle, section: "moteur", num: "03" },
  { href: "/dashboard/assistant", label: "Assistant", icon: Bot, section: "général", num: "04" },
  { href: "/dashboard/approvals", label: "Validations", icon: UserCheck, section: "moteur", num: "05" },
  { href: "/dashboard/schedules", label: "Planifications", icon: Clock, section: "moteur", num: "06" },
  { href: "/dashboard/integrations", label: "Intégrations", icon: Cable, section: "système", num: "07" },
  { href: "/dashboard/queue", label: "File d'attente", icon: Activity, section: "système", num: "08" },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3, section: "système", num: "09" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [railOpen, setRailOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const railRef = useRef<HTMLElement | null>(null);

  const { data: me, isLoading, isError } = useCurrentUser();
  const user = me?.data;
  const ready = !isLoading && Boolean(user);

  useEffect(() => {
    if (isError) {
      clearToken();
      router.replace("/login");
    }
  }, [isError, router]);

  useEffect(() => {
    if (!railOpen || pinned) return;

    const onMove = (event: PointerEvent) => {
      const rail = railRef.current;
      if (!rail) return;
      const box = rail.getBoundingClientRect();
      if (event.clientX - box.right > box.width / 3) {
        setRailOpen(false);
      }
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
  }, [railOpen, pinned]);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Token may already be expired server-side
    } finally {
      clearToken();
      router.replace("/login");
    }
  };

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-transparent text-signal">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  const drawerVisible = railOpen || pinned;

  return (
    <div className="flex h-screen flex-col bg-transparent text-paper md:flex-row">
      {/* Mobile horizontal navigation bar */}
      <nav
        aria-label="Navigation mobile"
        className="flex items-center gap-1 overflow-x-auto border-b border-rule-strong bg-surface/95 px-3 py-2 md:hidden"
      >
        <Link
          href="/dashboard"
          className="mr-2 font-mono text-[11px] font-bold tracking-[0.28em] text-signal"
        >
          WORKLESS
        </Link>
        {navItems.map((item) => {
          const isActive =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "shrink-0 rounded-[var(--radius)] px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-wider transition-colors",
                isActive
                  ? "bg-signal/12 text-signal"
                  : "text-muted hover:text-paper"
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Desktop niri-style gold thread trigger zone */}
      {!pinned && (
        <div
          className="fixed inset-y-0 left-0 z-40 hidden w-7 cursor-pointer md:block"
          onPointerEnter={() => setRailOpen(true)}
          onClick={() => setRailOpen(true)}
          aria-hidden
        >
          <div
            className={cn(
              "niri-thread absolute inset-y-0 left-0 w-[6px] transition-opacity duration-200",
              drawerVisible ? "opacity-100" : "opacity-65 hover:opacity-100"
            )}
          />
        </div>
      )}

      {/* Floating obsidian drawer (or docked when pinned) */}
      <aside
        ref={railRef}
        aria-label="Navigation principale"
        onFocusCapture={() => setRailOpen(true)}
        className={cn(
          "hidden md:flex md:flex-col md:w-[244px] border-r border-signal/25 bg-[#08080b]/96 transition-transform duration-200 ease-out",
          pinned
            ? "relative z-30 shrink-0 translate-x-0"
            : cn(
                "fixed inset-y-0 left-0 z-50 shadow-[28px_0_64px_rgba(0,0,0,0.9)]",
                drawerVisible ? "translate-x-0" : "-translate-x-full"
              )
        )}
      >
        <div className="flex items-center justify-between border-b border-rule-strong px-5 py-4">
          <Link
            href="/dashboard"
            className="font-mono text-[12px] font-bold tracking-[0.3em] text-signal"
          >
            WORKLESS
          </Link>
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            title={pinned ? "Détacher (mode fil d'or)" : "Épingler le panneau"}
            aria-label={pinned ? "Détacher la navigation" : "Épingler la navigation"}
            className="rounded-[var(--radius)] p-1.5 text-faint transition-colors hover:bg-raised hover:text-signal"
          >
            {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const isActive =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname === item.href || pathname.startsWith(item.href + "/");

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => {
                  if (!pinned) setRailOpen(false);
                }}
                className={cn(
                  "group flex items-center gap-3 border-l-2 px-3 py-2.5 text-[13px] font-medium transition-colors",
                  isActive
                    ? "border-signal bg-signal/8 text-paper"
                    : "border-transparent text-muted hover:bg-white/[0.04] hover:text-paper"
                )}
              >
                <span
                  className={cn(
                    "font-mono text-[10px] tabular-nums",
                    isActive ? "text-signal" : "text-faint group-hover:text-muted"
                  )}
                >
                  {item.num}
                </span>
                <item.icon
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    isActive ? "text-signal" : "text-faint group-hover:text-paper"
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-rule px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius)] border border-signal/40 bg-signal/10 font-mono text-[11px] font-bold text-signal">
              {user?.name?.charAt(0)?.toUpperCase() ?? "?"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-semibold leading-tight text-paper">
                {user?.name ?? "Compte"}
              </p>
              <p className="truncate font-mono text-[10.5px] text-faint">
                {user?.email ?? ""}
              </p>
            </div>
            <button
              onClick={handleLogout}
              title="Se déconnecter"
              aria-label="Se déconnecter"
              className="rounded-[var(--radius)] p-1.5 text-faint transition-colors hover:bg-brick/15 hover:text-brick"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
          {!pinned && (
            <p className="mt-3 font-mono text-[10px] leading-relaxed text-faint">
              Survolez le bord gauche · l&apos;écran reste libre
            </p>
          )}
        </div>
      </aside>

      <main
        className={cn(
          "flex-1 overflow-auto bg-transparent",
          !pinned && "md:pl-2"
        )}
      >
        {children}
      </main>
    </div>
  );
}
