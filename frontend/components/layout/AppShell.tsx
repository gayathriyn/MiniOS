"use client";

import {
  BookOpen,
  Cpu,
  GitCompareArrows,
  History,
  LayoutDashboard,
  Layers,
  MemoryStick,
  Menu,
  Moon,
  Settings,
  ShieldAlert,
  Sun,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { useTheme } from "@/hooks/useTheme";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        href: "/",
        label: "Dashboard",
        icon: LayoutDashboard,
        description: "Activity and resource summaries",
      },
    ],
  },
  {
    label: "Labs",
    items: [
      {
        href: "/scheduling",
        label: "CPU Scheduling",
        icon: Cpu,
        description: "Run and inspect six schedulers",
      },
      {
        href: "/memory",
        label: "Memory Management",
        icon: MemoryStick,
        description: "Contiguous allocation and fragmentation",
      },
      {
        href: "/virtual-memory",
        label: "Virtual Memory",
        icon: Layers,
        description: "FIFO, LRU and Optimal page replacement",
      },
      {
        href: "/processes",
        label: "Process Management",
        icon: Workflow,
        description: "Lifecycle states and transition history",
      },
      {
        href: "/deadlock",
        label: "Deadlock Analysis",
        icon: ShieldAlert,
        description: "Resource graphs and Banker's algorithm",
      },
      {
        href: "/compare",
        label: "Algorithm Comparison",
        icon: GitCompareArrows,
        description: "Compare schedulers on one workload",
      },
    ],
  },
  {
    label: "Workspace",
    items: [
      {
        href: "/history",
        label: "Simulation History",
        icon: History,
        description: "Stored runs and exports",
      },
      {
        href: "/settings",
        label: "Settings",
        icon: Settings,
        description: "Theme and lab defaults",
      },
      {
        href: "/docs",
        label: "Documentation",
        icon: BookOpen,
        description: "Architecture, algorithms and API notes",
      },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

type ApiStatus = "checking" | "online" | "degraded" | "offline";

function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [engineVersion, setEngineVersion] = useState<string | null>(null);
  const { resolvedTheme, toggleTheme, mounted } = useTheme();

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    const checkHealth = async () => {
      try {
        const health = await api.health();
        if (cancelled) {
          return;
        }
        setEngineVersion(health.engine.version);
        setApiStatus(
          health.status === "ok" && health.engine.available ? "online" : "degraded",
        );
      } catch {
        if (!cancelled) {
          setApiStatus("offline");
          setEngineVersion(null);
        }
      }
    };
    void checkHealth();
    const timer = window.setInterval(() => void checkHealth(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const currentItem =
    ALL_ITEMS.find((item) => isActivePath(pathname, item.href)) ?? ALL_ITEMS[0];

  const statusLabel =
    apiStatus === "checking"
      ? "Checking API"
      : apiStatus === "online"
        ? "Engine connected"
        : apiStatus === "degraded"
          ? "Engine unavailable"
          : "API offline";

  const statusDot =
    apiStatus === "online"
      ? "bg-emerald-500"
      : apiStatus === "degraded"
        ? "bg-amber-500"
        : apiStatus === "offline"
          ? "bg-rose-500"
          : "bg-slate-400 animate-pulse";

  const statusText =
    apiStatus === "online"
      ? "text-emerald-700 dark:text-emerald-300"
      : apiStatus === "degraded"
        ? "text-amber-700 dark:text-amber-300"
        : apiStatus === "offline"
          ? "text-rose-700 dark:text-rose-300"
          : "text-slate-500 dark:text-slate-400";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950 dark:bg-slate-950 dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-sky-600 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900/95",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-5">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-violet-600 text-white shadow-lg shadow-sky-500/20">
              <Cpu className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-base font-bold tracking-tight text-slate-950 dark:text-white">
                MiniOS
              </span>
              <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Resource management simulator
              </span>
            </span>
          </Link>
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const active = isActivePath(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group flex items-start gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
                          active
                            ? "bg-sky-50 font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white",
                        )}
                      >
                        <Icon
                          className={cn(
                            "mt-0.5 h-4 w-4 shrink-0",
                            active
                              ? "text-sky-600 dark:text-sky-300"
                              : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300",
                          )}
                          aria-hidden="true"
                        />
                        <span className="min-w-0">
                          <span className="block leading-5">{item.label}</span>
                          <span className="mt-0.5 hidden text-[11px] font-normal leading-4 text-slate-400 sm:block dark:text-slate-500">
                            {item.description}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              A simulator, not a kernel
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              All algorithms run in the C++ engine on simulated workloads. MiniOS never touches real
              system processes.
            </p>
            <p className="mt-2 font-mono text-[10px] text-slate-400 dark:text-slate-500">
              v1.0.0 · protocol 1
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen flex-col lg:pl-72">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/85 px-4 backdrop-blur sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-950/80">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={sidebarOpen}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                {currentItem.label}
              </p>
              <p className="hidden truncate text-[11px] text-slate-500 sm:block dark:text-slate-400">
                {currentItem.description}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900",
                statusText,
              )}
              title={
                apiStatus === "online" && engineVersion
                  ? `C++ engine v${engineVersion} is available`
                  : statusLabel
              }
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", statusDot)} aria-hidden="true" />
              <span className="hidden sm:inline">{statusLabel}</span>
              <span className="sm:hidden">
                {apiStatus === "online" ? "Online" : apiStatus === "checking" ? "…" : "Offline"}
              </span>
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label={
                mounted && resolvedTheme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
            >
              {mounted && resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </main>

        <footer className="border-t border-slate-200 px-4 py-4 text-center text-[11px] text-slate-500 sm:px-6 lg:px-8 dark:border-slate-800 dark:text-slate-500">
          MiniOS · operating-system resource management simulator · algorithms executed by the
          compiled C++ engine
        </footer>
      </div>
    </div>
  );
}
