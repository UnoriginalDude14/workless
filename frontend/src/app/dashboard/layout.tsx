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
  ChevronDown,
  Clock,
  Activity,
  UserCheck,
  LogOut,
  Loader2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authApi, type AuthUser } from "@/lib/api";
import { clearToken, isAuthenticated } from "@/lib/auth";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: Home },
  { href: "/dashboard/workflows", label: "Workflows", icon: Workflow },
  { href: "/dashboard/executions", label: "Exécutions", icon: PlayCircle },
  { href: "/dashboard/approvals", label: "Approvals", icon: UserCheck },
  { href: "/dashboard/schedules", label: "Schedules", icon: Clock },
  { href: "/dashboard/integrations", label: "Intégrations", icon: Cable },
  { href: "/dashboard/queue", label: "Queue", icon: Activity },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  // A token is the only thing that makes the dashboard meaningful: without it
  // every page would render empty states instead of an honest "log in".
  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace("/login");
      return;
    }

    let cancelled = false;

    authApi
      .me()
      .then((response) => {
        if (!cancelled) {
          setUser(response.data);
          setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearToken();
          router.replace("/login");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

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
      <div className="flex h-screen items-center justify-center bg-zinc-950 text-zinc-500">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex flex-col border-r border-zinc-800 bg-zinc-900 transition-all duration-200",
          collapsed ? "w-16" : "w-60"
        )}
      >
        {/* Logo */}
        <div className="flex h-14 items-center gap-2 border-b border-zinc-800 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600">
            <Workflow className="h-4 w-4 text-white" />
          </div>
          {!collapsed && (
            <span className="font-bold text-lg tracking-tight">Workless</span>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 p-2">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  isActive
                    ? "bg-violet-600/10 text-violet-400"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                )}
                title={collapsed ? item.label : undefined}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* User */}
        <div className="border-t border-zinc-800 p-3">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-600 text-xs font-bold uppercase">
              {user?.name?.charAt(0) ?? "?"}
            </div>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{user?.name ?? "Compte"}</p>
                <p className="text-xs text-zinc-500 truncate">{user?.email ?? ""}</p>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={handleLogout}
                title="Se déconnecter"
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Collapse toggle */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="border-t border-zinc-800 p-3 text-zinc-500 hover:text-zinc-300"
        >
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform mx-auto",
              collapsed ? "rotate-90" : "rotate-0"
            )}
          />
        </button>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto bg-zinc-950">
        {children}
      </main>
    </div>
  );
}
