"use client";

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  GitCompareArrows,
  Layers,
  MemoryStick,
  RefreshCw,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { api, getApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  formatDateTime,
  formatMemory,
  formatMs,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import { ALGORITHM_SHORT_LABELS } from "@/lib/scheduling";
import { simulationKindLabel, simulationKindTone } from "@/lib/simulations";
import { VIRTUAL_MEMORY_LABELS } from "@/lib/virtualMemory";
import type { DashboardResponse, ProcessState, VirtualMemoryAlgorithm } from "@/types/api";

const linkButtonClass =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white dark:focus-visible:ring-offset-slate-950";

const quickLinks = [
  {
    href: "/scheduling",
    label: "CPU Scheduling Lab",
    description: "Run FCFS, SJF, SRTF, Round Robin or priority scheduling.",
    icon: Cpu,
    tone: "text-violet-600 dark:text-violet-300",
  },
  {
    href: "/memory",
    label: "Memory Management Lab",
    description: "Allocate and release blocks with First, Best or Worst Fit.",
    icon: MemoryStick,
    tone: "text-emerald-600 dark:text-emerald-300",
  },
  {
    href: "/virtual-memory",
    label: "Virtual Memory Lab",
    description: "Step through FIFO, LRU and Optimal page replacement.",
    icon: Layers,
    tone: "text-amber-600 dark:text-amber-300",
  },
  {
    href: "/deadlock",
    label: "Deadlock Analysis",
    description: "Run detection with a resource graph or Banker's safety check.",
    icon: ShieldCheck,
    tone: "text-rose-600 dark:text-rose-300",
  },
];

function MiniMetric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className="numeric mt-1 text-lg font-bold text-slate-950 dark:text-white">{value}</p>
      {hint ? (
        <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .dashboard()
      .then((response) => {
        if (!cancelled) {
          setData(response);
          setError(null);
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(getApiError(caught).message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const algorithmRuns = useMemo(() => {
    if (!data) {
      return [];
    }
    return Object.entries(data.scheduling.algorithm_runs).sort((a, b) => b[1] - a[1]);
  }, [data]);

  const pageReplacementRuns = useMemo(() => {
    if (!data) {
      return [];
    }
    return Object.entries(data.virtual_memory.algorithm_runs).sort((a, b) => b[1] - a[1]);
  }, [data]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Dashboard"
          title="MiniOS dashboard"
          description="An overview of real simulations recorded by the MiniOS backend and executed by the compiled C++ engine."
        />
        <PageSkeleton />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Dashboard"
          title="MiniOS dashboard"
          description="An overview of real simulations recorded by the MiniOS backend and executed by the compiled C++ engine."
        />
        <ErrorState
          title="Dashboard data could not be loaded"
          message={error}
          onRetry={() => setVersion((value) => value + 1)}
        />
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const schedulingRuns = data.scheduling.runs + data.scheduling.comparisons;
  const memoryUtilization =
    data.memory.total_memory > 0 ? data.memory.allocated_memory / data.memory.total_memory : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard"
        title="MiniOS dashboard"
        description="An overview of real simulations recorded by the MiniOS backend and executed by the compiled C++ engine. All figures below come from stored results — nothing is simulated or estimated on this page."
        actions={
          <>
            <span className="hidden text-[11px] text-slate-500 sm:inline dark:text-slate-400">
              Updated {formatDateTime(data.generated_at)}
            </span>
            <Button
              variant="outline"
              onClick={() => setVersion((value) => value + 1)}
              loading={loading}
            >
              {loading ? null : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Refresh
            </Button>
          </>
        }
      />

      {error ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <span className="min-w-0 break-words">Dashboard refresh failed: {error}</span>
          <button
            type="button"
            className="shrink-0 font-semibold underline underline-offset-2"
            onClick={() => setVersion((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      ) : null}

      {data.engine.available ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
          <p>
            <strong>C++ engine connected.</strong> Engine version{" "}
            {data.engine.version ?? "unknown"}
            {data.engine.protocol_version !== null
              ? `, protocol ${data.engine.protocol_version}`
              : ""}
            . New simulations will be executed by the compiled engine through the backend&apos;s
            JSON subprocess interface.
          </p>
        </div>
      ) : (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" aria-hidden="true" />
          <p>
            <strong>C++ engine unavailable.</strong>{" "}
            {data.engine.error?.message ??
              "The backend cannot reach the compiled MiniOS engine. New simulations will fail instead of returning fallback results."}{" "}
            Check the build and configuration steps in the documentation.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total simulations"
          value={formatNumber(data.total_simulations, 0)}
          hint="All recorded engine runs across every lab"
          icon={Database}
          tone="sky"
          tooltip="Every successful simulation call is stored in the SQLite database, including scheduling, memory, page replacement, process and deadlock runs."
        />
        <StatCard
          label="Scheduling runs"
          value={formatNumber(schedulingRuns, 0)}
          hint={`${formatNumber(data.scheduling.runs, 0)} single · ${formatNumber(
            data.scheduling.comparisons,
            0,
          )} comparison(s)`}
          icon={Cpu}
          tone="violet"
        />
        <StatCard
          label="Memory allocated"
          value={formatMemory(data.memory.allocated_memory)}
          hint={`${formatNumber(data.memory.pools, 0)} pool(s) · ${formatPercent(
            memoryUtilization,
          )} of ${formatMemory(data.memory.total_memory)}`}
          icon={MemoryStick}
          tone="emerald"
          tooltip="Allocated bytes across all memory pools divided by total pool size. Pool metrics are computed by the C++ allocator."
        />
        <StatCard
          label="Page faults recorded"
          value={formatNumber(data.virtual_memory.total_faults, 0)}
          hint={`${formatNumber(data.virtual_memory.runs, 0)} run(s) · overall hit ratio ${formatPercent(
            data.virtual_memory.overall_hit_ratio,
          )}`}
          icon={Layers}
          tone="amber"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Recent simulation activity</CardTitle>
              <CardDescription>
                The newest simulations stored by the backend. Select a row to view its inputs and
                full results.
              </CardDescription>
            </div>
            <Link href="/history" className="text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400">
              View all history
            </Link>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {data.recent_simulations.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No simulations recorded yet"
                description="Run a scheduling, memory, page replacement, process or deadlock simulation and it will appear here."
                className="border-0 py-6"
                action={
                  <Link href="/scheduling" className={linkButtonClass}>
                    Open CPU Scheduling Lab
                  </Link>
                }
              />
            ) : (
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    <th scope="col" className="py-2 pr-3 font-semibold">Time</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Kind</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Simulation</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Engine time</th>
                    <th scope="col" className="py-2 text-right font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_simulations.map((simulation) => (
                    <tr
                      key={simulation.id}
                      className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                    >
                      <td className="whitespace-nowrap py-2.5 pr-3 text-slate-500 dark:text-slate-400">
                        {formatDateTime(simulation.created_at)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={simulationKindTone(simulation.kind)}>
                          {simulationKindLabel(simulation.kind)}
                        </Badge>
                      </td>
                      <td className="max-w-[20rem] py-2.5 pr-3">
                        <span className="block truncate font-medium text-slate-800 dark:text-slate-100">
                          {simulation.title}
                        </span>
                      </td>
                      <td className="numeric whitespace-nowrap py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                        {formatMs(simulation.duration_ms)}
                      </td>
                      <td className="py-2.5 text-right">
                        <Link
                          href={`/history?simulation=${encodeURIComponent(simulation.id)}`}
                          className="font-semibold text-sky-600 hover:underline dark:text-sky-400"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Quick actions</CardTitle>
              <CardDescription>Jump into a lab and run a real simulation.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {quickLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition hover:border-sky-300 hover:bg-sky-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-sky-800 dark:hover:bg-sky-950/30"
                >
                  <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", item.tone)} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {item.description}
                    </span>
                  </span>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Scheduling statistics</CardTitle>
              <CardDescription>
                Averages across the {formatNumber(data.scheduling.runs, 0)} single scheduling run(s)
                — {formatNumber(data.scheduling.comparisons, 0)} comparison(s) also recorded.
              </CardDescription>
            </div>
            <Cpu className="h-4 w-4 text-violet-500" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {schedulingRuns === 0 ? (
              <EmptyState
                icon={Cpu}
                title="No scheduling runs yet"
                description="Run a scheduler or compare algorithms to populate these statistics."
                className="border-0 py-5"
                action={
                  <Link href="/scheduling" className={linkButtonClass}>
                    Open CPU Scheduling Lab
                  </Link>
                }
              />
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <MiniMetric
                    label="Avg waiting"
                    value={formatNumber(data.scheduling.average_waiting_time)}
                  />
                  <MiniMetric
                    label="Avg turnaround"
                    value={formatNumber(data.scheduling.average_turnaround_time)}
                  />
                  <MiniMetric
                    label="Avg response"
                    value={formatNumber(data.scheduling.average_response_time)}
                  />
                  <MiniMetric
                    label="Avg CPU utilization"
                    value={formatPercent(data.scheduling.average_cpu_utilization)}
                  />
                  <MiniMetric
                    label="Avg context switches"
                    value={formatNumber(data.scheduling.average_context_switches)}
                  />
                  <MiniMetric
                    label="Processes scheduled"
                    value={formatNumber(data.scheduling.total_processes, 0)}
                  />
                </div>
                {algorithmRuns.length > 0 ? (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Runs by algorithm
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {algorithmRuns.map(([algorithm, count]) => (
                        <Badge key={algorithm} tone="neutral">
                          {ALGORITHM_SHORT_LABELS[algorithm] ?? algorithm}: {count}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}
                <Link
                  href="/compare"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                >
                  <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                  Compare algorithms on one workload
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Memory allocation summary</CardTitle>
              <CardDescription>
                Current allocator state across {formatNumber(data.memory.pools, 0)} pool(s).
              </CardDescription>
            </div>
            <MemoryStick className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {data.memory.pools === 0 ? (
              <EmptyState
                icon={MemoryStick}
                title="No memory pools yet"
                description="Create a memory pool and allocate blocks to see live fragmentation statistics."
                className="border-0 py-5"
                action={
                  <Link href="/memory" className={linkButtonClass}>
                    Open Memory Management Lab
                  </Link>
                }
              />
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <MiniMetric
                    label="Allocated"
                    value={formatMemory(data.memory.allocated_memory)}
                    hint={`${formatPercent(memoryUtilization)} utilization`}
                  />
                  <MiniMetric label="Free" value={formatMemory(data.memory.free_memory)} />
                  <MiniMetric
                    label="Internal frag."
                    value={formatMemory(data.memory.internal_fragmentation)}
                  />
                  <MiniMetric
                    label="External frag."
                    value={formatMemory(data.memory.external_fragmentation)}
                  />
                  <MiniMetric
                    label="Allocation attempts"
                    value={formatNumber(data.memory.allocation_attempts, 0)}
                    hint={`${data.memory.allocation_failures} failed`}
                  />
                  <MiniMetric
                    label="Releases"
                    value={formatNumber(data.memory.releases, 0)}
                    hint={`${data.memory.release_failures} failed`}
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                        <th scope="col" className="px-3 py-2 font-semibold">Pool</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Allocated</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Free</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Utilization</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Free blocks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.memory.pool_summaries.map((pool) => (
                        <tr
                          key={pool.id}
                          className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                        >
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {pool.name}
                          </td>
                          <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                            {formatMemory(pool.allocated)}
                          </td>
                          <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                            {formatMemory(pool.free)}
                          </td>
                          <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                            {formatPercent(pool.utilization)}
                          </td>
                          <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                            {pool.free_block_count}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Page replacement statistics</CardTitle>
              <CardDescription>
                Aggregate results across {formatNumber(data.virtual_memory.runs, 0)} run(s).
              </CardDescription>
            </div>
            <Layers className="h-4 w-4 text-amber-500" aria-hidden="true" />
          </CardHeader>
          <CardContent className="space-y-4">
            {data.virtual_memory.runs === 0 ? (
              <EmptyState
                icon={Layers}
                title="No page replacement runs yet"
                description="Run FIFO, LRU or Optimal to populate hit and fault statistics."
                className="border-0 py-5"
                action={
                  <Link href="/virtual-memory" className={linkButtonClass}>
                    Open Virtual Memory Lab
                  </Link>
                }
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <MiniMetric
                    label="Total hits"
                    value={formatNumber(data.virtual_memory.total_hits, 0)}
                  />
                  <MiniMetric
                    label="Total faults"
                    value={formatNumber(data.virtual_memory.total_faults, 0)}
                  />
                  <MiniMetric
                    label="Overall hit ratio"
                    value={formatPercent(data.virtual_memory.overall_hit_ratio)}
                    hint="hits ÷ references"
                  />
                  <MiniMetric
                    label="Average hit ratio"
                    value={formatPercent(data.virtual_memory.average_hit_ratio)}
                    hint="mean of run hit ratios"
                  />
                </div>
                {pageReplacementRuns.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {pageReplacementRuns.map(([algorithm, count]) => (
                      <Badge key={algorithm} tone="neutral">
                        {VIRTUAL_MEMORY_LABELS[algorithm as VirtualMemoryAlgorithm] ?? algorithm}:{" "}
                        {count}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Process states</CardTitle>
              <CardDescription>
                {formatNumber(data.processes.total, 0)} simulated process record(s).
              </CardDescription>
            </div>
            <Workflow className="h-4 w-4 text-sky-500" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {data.processes.total === 0 ? (
              <EmptyState
                icon={Workflow}
                title="No simulated processes yet"
                description="Create a process and move it through the lifecycle states."
                className="border-0 py-5"
                action={
                  <Link href="/processes" className={linkButtonClass}>
                    Open Process Management
                  </Link>
                }
              />
            ) : (
              <div className="space-y-3">
                <dl className="grid grid-cols-5 gap-2">
                  {(["NEW", "READY", "RUNNING", "WAITING", "TERMINATED"] as ProcessState[]).map(
                    (state) => (
                      <div
                        key={state}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 px-2 py-2.5 text-center dark:border-slate-800 dark:bg-slate-950/40"
                      >
                        <dt className="text-[9px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {state}
                        </dt>
                        <dd className="numeric mt-1 text-base font-bold text-slate-950 dark:text-white">
                          {formatNumber(data.processes.by_state[state] ?? 0, 0)}
                        </dd>
                      </div>
                    ),
                  )}
                </dl>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Counts reflect the stored lifecycle state of each simulated process. MiniOS never
                  inspects or controls real operating-system processes.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Deadlock analysis</CardTitle>
              <CardDescription>Detection verdicts and Banker&apos;s safety checks.</CardDescription>
            </div>
            <ShieldCheck className="h-4 w-4 text-rose-500" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {data.deadlock.detection_runs === 0 && data.deadlock.bankers_runs === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="No deadlock analysis yet"
                description="Run deadlock detection or Banker's algorithm to see verdict statistics."
                className="border-0 py-5"
                action={
                  <Link href="/deadlock" className={linkButtonClass}>
                    Open Deadlock Analysis
                  </Link>
                }
              />
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <MiniMetric
                    label="Detection runs"
                    value={formatNumber(data.deadlock.detection_runs, 0)}
                    hint={`${data.deadlock.deadlocks_found} found a deadlock`}
                  />
                  <MiniMetric
                    label="Banker's runs"
                    value={formatNumber(data.deadlock.bankers_runs, 0)}
                    hint={`${data.deadlock.safe_states} safe · ${data.deadlock.unsafe_states} unsafe`}
                  />
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  An unsafe Banker&apos;s result is a warning that no safe completion order exists,
                  not proof that a deadlock has already happened. Detection results report confirmed
                  deadlocks.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
