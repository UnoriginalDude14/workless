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
  ChevronLeft,
  Clock,
  Activity,
  UserCheck,
  LogOut,
  Loader2,
  Bot,
} from "lucide-react";
import { useEffect, useState } from "react";
import { authApi } from "@/lib/api";
import { clearToken } from "@/lib/auth";
import { useCurrentUser } from "@/lib/use-current-user";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: Home, section: "général" },
  { href: "/dashboard/assistant", label: "Assistant", icon: Bot, section: "général" },
  { href: "/dashboard/workflows", label: "Workflows", icon: Workflow, section: "moteur" },
  { href: "/dashboard/executions", label: "Exécutions", icon: PlayCircle, section: "moteur" },
  { href: "/dashboard/approvals", label: "Validations", icon: UserCheck, section: "moteur" },
  { href: "/dashboard/schedules", label: "Planifications", icon: Clock, section: "moteur" },
  { href: "/dashboard/integrations", label: "Intégrations", icon: Cable, section: "système" },
  { href: "/dashboard/queue", label: "File d'attente", icon: Activity, section: "système" },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3, section: "système" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);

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
      // Token may already be expired server-side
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
    <div className="flex h-screen flex-col bg-ground text-paper md:flex-row">
      <aside
        aria-label="Navigation principale"
        className={cn(
          "flex shrink-0 overflow-x-auto border-b border-rule bg-ground transition-[width] duration-150 md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-b-0 md:border-r",
          "w-full md:w-auto",
          collapsed ? "md:w-[64px]" : "md:w-[228px]"
        )}
      >
        <div className="hidden shrink-0 items-center justify-between border-b border-rule px-4 py-4 md:flex">
          <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius)] bg-paper font-mono text-[13px] font-semibold text-ground">
              W
            </span>
            {!collapsed && (
              <span className="truncate text-[15px] font-semibold tracking-tight text-paper">
                Workless
              </span>
            )}
          </Link>
          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              aria-label="Replier la barre latérale"
              className="rounded-[var(--radius)] p-1 text-faint transition-colors hover:bg-raised hover:text-paper"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex flex-1 items-center gap-1 px-2 py-2 md:block md:space-y-0.5 md:overflow-y-auto md:px-2.5 md:py-3">
          {navItems.map((item, index) => {
            const isActive =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname === item.href || pathname.startsWith(item.href + "/");
            const startsSection =
              index === 0 || navItems[index - 1].section !== item.section;

            return (
              <div key={item.href}>
                {startsSection && !collapsed && (
                  <p
                    className={cn(
                      "eyebrow hidden px-2.5 pb-1.5 md:block",
                      index === 0 ? "pt-1" : "pt-4"
                    )}
                  >
                    {item.section}
                  </p>
                )}
                {startsSection && collapsed && index > 0 && (
                  <div className="mx-2 my-2 hidden h-px bg-rule md:block" />
                )}
                <Link
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "relative flex shrink-0 items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-[13px] font-medium transition-colors md:shrink",
                    collapsed && "justify-center px-0",
                    isActive
                      ? "bg-raised text-paper"
                      : "text-muted hover:bg-raised/60 hover:text-paper"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-signal-text hidden md:block"
                    />
                  )}
                  <item.icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-signal-text" : "text-faint"
                    )}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              </div>
            );
          })}
        </nav>

        {collapsed && (
          <button
            onClick={() => setCollapsed(false)}
            aria-label="Déplier la barre latérale"
            className="hidden items-center justify-center border-t border-rule py-2.5 text-faint hover:bg-raised hover:text-paper md:flex"
          >
            <ChevronLeft className="h-4 w-4 rotate-180" />
          </button>
        )}

        <div className="hidden border-t border-rule px-3 py-3 md:block">
          <div className={cn("flex items-center gap-2.5", collapsed && "justify-center")}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius)] border border-rule-strong bg-surface font-mono text-[11px] font-medium text-paper">
              {user?.name?.charAt(0)?.toUpperCase() ?? "?"}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium leading-tight text-paper">
                  {user?.name ?? "Compte"}
                </p>
                <p className="truncate font-mono text-[11px] text-faint">
                  {user?.email ?? ""}
                </p>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={handleLogout}
                title="Se déconnecter"
                aria-label="Se déconnecter"
                className="rounded-[var(--radius)] p-1.5 text-faint transition-colors hover:bg-raised hover:text-brick"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-auto bg-ground">{children}</main>
    </div>
  );
}
