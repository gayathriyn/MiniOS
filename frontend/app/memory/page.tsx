"use client";

import {
  Boxes,
  CheckCircle2,
  History as HistoryIcon,
  Layers,
  Maximize2,
  MemoryStick,
  PieChart,
  Plus,
  RefreshCw,
  Split,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { MemoryMap } from "@/components/memory/MemoryMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, inputClassName, selectClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { usePreferences } from "@/hooks/usePreferences";
import { useToast } from "@/hooks/useToast";
import { api, getApiError } from "@/lib/api";
import {
  formatDateTime,
  formatMemory,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import type {
  AllocationStrategy,
  MemoryOperationResult,
  MemoryPool,
  MemoryStrategyInfo,
  SimulationSummary,
} from "@/types/api";

function nextPoolName(pools: MemoryPool[]): string {
  const names = new Set(pools.map((pool) => pool.name));
  let index = pools.length + 1;
  while (names.has(`pool-${index}`)) {
    index += 1;
  }
  return `pool-${index}`;
}

function integerOrNaN(value: string): number {
  return value === "" ? Number.NaN : Number(value);
}

function summaryNumber(summary: Record<string, unknown>, key: string): number | null {
  const value = summary[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function summaryText(summary: Record<string, unknown>, key: string): string {
  const value = summary[key];
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

export default function MemoryPage() {
  const { preferences, loaded } = usePreferences();
  const { pushToast } = useToast();

  const [pools, setPools] = useState<MemoryPool[]>([]);
  const [strategies, setStrategies] = useState<MemoryStrategyInfo[]>([]);
  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [poolName, setPoolName] = useState("pool-1");
  const [totalSize, setTotalSize] = useState(1000);
  const [allocationUnit, setAllocationUnit] = useState(8);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [processId, setProcessId] = useState("A");
  const [size, setSize] = useState(200);
  const [strategy, setStrategy] = useState<AllocationStrategy>("first_fit");
  const [releaseProcessId, setReleaseProcessId] = useState("");
  const [operationError, setOperationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<"allocate" | "release" | null>(null);

  const [history, setHistory] = useState<SimulationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  const refreshPools = useCallback(async (preferredId?: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [poolList, strategyList] = await Promise.all([
        api.listMemoryPools(),
        api.listMemoryStrategies(),
      ]);
      setPools(poolList);
      setStrategies(strategyList);
      setSelectedPoolId((current) => {
        const candidate = preferredId ?? current;
        if (candidate && poolList.some((pool) => pool.id === candidate)) {
          return candidate;
        }
        return poolList[0]?.id ?? null;
      });
    } catch (error) {
      setLoadError(getApiError(error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPools();
  }, [refreshPools]);

  useEffect(() => {
    if (loaded) {
      setTotalSize(preferences.defaultMemorySize);
      setAllocationUnit(preferences.defaultAllocationUnit);
    }
  }, [loaded, preferences.defaultMemorySize, preferences.defaultAllocationUnit]);

  const selectedPool = useMemo(
    () => pools.find((pool) => pool.id === selectedPoolId) ?? null,
    [pools, selectedPoolId],
  );

  const allocatedProcessIds = useMemo(() => {
    if (!selectedPool) {
      return [];
    }
    return Array.from(
      new Set(
        selectedPool.blocks
          .map((block) => block.process_id)
          .filter((value): value is string => value !== null),
      ),
    );
  }, [selectedPool]);

  useEffect(() => {
    if (allocatedProcessIds.length === 0) {
      setReleaseProcessId("");
      return;
    }
    setReleaseProcessId((current) =>
      allocatedProcessIds.includes(current) ? current : allocatedProcessIds[0],
    );
  }, [allocatedProcessIds]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedPoolId) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    Promise.all([
      api.listSimulations({ kind: "memory_allocate", limit: 30 }),
      api.listSimulations({ kind: "memory_release", limit: 30 }),
    ])
      .then(([allocations, releases]) => {
        if (cancelled) {
          return;
        }
        const merged = [...allocations.items, ...releases.items]
          .filter((item) => item.summary.pool_id === selectedPoolId)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 12);
        setHistory(merged);
      })
      .catch(() => {
        if (!cancelled) {
          setHistory([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPoolId, historyVersion]);

  const applyPoolResult = (poolId: string, result: MemoryOperationResult) => {
    setPools((current) =>
      current.map((pool) =>
        pool.id === poolId
          ? {
              ...pool,
              blocks: result.state.blocks,
              metrics: result.metrics,
              updated_at: new Date().toISOString(),
            }
          : pool,
      ),
    );
  };

  const openCreateForm = () => {
    setPoolName(nextPoolName(pools));
    setTotalSize(preferences.defaultMemorySize);
    setAllocationUnit(preferences.defaultAllocationUnit);
    setCreateError(null);
    setShowCreate(true);
  };

  const handleCreatePool = async () => {
    const name = poolName.trim();
    if (!name || name.length > 64) {
      setCreateError("Pool name must be between 1 and 64 characters.");
      return;
    }
    if (!Number.isInteger(totalSize) || totalSize < 1 || totalSize > 1_000_000_000) {
      setCreateError("Total size must be an integer between 1 and 1,000,000,000 bytes.");
      return;
    }
    if (!Number.isInteger(allocationUnit) || allocationUnit < 1 || allocationUnit > 1_000_000) {
      setCreateError("Allocation unit must be an integer between 1 and 1,000,000 bytes.");
      return;
    }
    if (allocationUnit > totalSize) {
      setCreateError("Allocation unit must not exceed the total pool size.");
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const created = await api.createMemoryPool({
        name,
        total_size: totalSize,
        allocation_unit: allocationUnit,
      });
      setPools((current) => [created, ...current]);
      setSelectedPoolId(created.id);
      setShowCreate(false);
      setOperationError(null);
      setHistoryVersion((value) => value + 1);
      pushToast({
        tone: "success",
        title: "Memory pool created",
        description: `${created.name}: ${formatMemory(created.total_size)} with ${formatMemory(
          created.allocation_unit,
        )} allocation unit.`,
      });
    } catch (error) {
      const apiError = getApiError(error);
      setCreateError(apiError.message);
      pushToast({ tone: "error", title: "Pool creation failed", description: apiError.message });
    } finally {
      setCreating(false);
    }
  };

  const handleAllocate = async () => {
    if (!selectedPool) {
      return;
    }
    const owner = processId.trim();
    if (!owner || owner.length > 64) {
      setOperationError("Process ID must be between 1 and 64 characters.");
      return;
    }
    if (!Number.isInteger(size) || size < 1 || size > 1_000_000_000) {
      setOperationError("Requested size must be an integer between 1 and 1,000,000,000 bytes.");
      return;
    }

    setSubmitting("allocate");
    setOperationError(null);
    try {
      const response = await api.allocateMemory(selectedPool.id, {
        process_id: owner,
        size,
        strategy,
      });
      const result = response.result;
      if (result.success) {
        applyPoolResult(selectedPool.id, result);
        pushToast({
          tone: "success",
          title: "Allocation complete",
          description: `Allocated ${formatMemory(result.allocation?.size ?? size)} at offset ${
            result.allocation?.start ?? 0
          } for ${owner}.`,
        });
      } else {
        setOperationError(result.message);
        pushToast({
          tone: "error",
          title: "Allocation failed",
          description: result.message,
        });
      }
      setHistoryVersion((value) => value + 1);
    } catch (error) {
      const apiError = getApiError(error);
      setOperationError(apiError.message);
      pushToast({ tone: "error", title: "Allocation failed", description: apiError.message });
    } finally {
      setSubmitting(null);
    }
  };

  const handleRelease = async () => {
    if (!selectedPool || !releaseProcessId) {
      return;
    }
    setSubmitting("release");
    setOperationError(null);
    try {
      const response = await api.releaseMemory(selectedPool.id, releaseProcessId);
      const result = response.result;
      applyPoolResult(selectedPool.id, result);
      pushToast({
        tone: "success",
        title: "Memory released",
        description: `Released ${formatMemory(result.released_size)} owned by ${releaseProcessId}.`,
      });
      setHistoryVersion((value) => value + 1);
    } catch (error) {
      const apiError = getApiError(error);
      setOperationError(apiError.message);
      pushToast({ tone: "error", title: "Release failed", description: apiError.message });
      setHistoryVersion((value) => value + 1);
    } finally {
      setSubmitting(null);
    }
  };

  if (loading && pools.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Memory Management Lab"
          title="Memory management lab"
          description="Configure a contiguous memory pool, allocate and release blocks, and inspect fragmentation from the real C++ allocator state."
        />
        <PageSkeleton />
      </div>
    );
  }

  if (loadError && pools.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Memory Management Lab"
          title="Memory management lab"
          description="Configure a contiguous memory pool, allocate and release blocks, and inspect fragmentation from the real C++ allocator state."
        />
        <ErrorState
          title="Memory pools could not be loaded"
          message={loadError}
          onRetry={() => void refreshPools()}
        />
      </div>
    );
  }

  const busy = submitting !== null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Memory Management Lab"
        title="Memory management lab"
        description="Configure a contiguous memory pool, allocate and release blocks, and inspect fragmentation from the real C++ allocator state. Allocated sizes round up to the pool's allocation unit."
      />

      {pools.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-end sm:justify-between">
            <Field
              label="Memory pool"
              htmlFor="pool-select"
              className="sm:w-80"
              hint="Each pool keeps its own block map and allocation history."
            >
              <select
                id="pool-select"
                className={selectClassName}
                value={selectedPoolId ?? ""}
                onChange={(event) => {
                  setSelectedPoolId(event.target.value);
                  setOperationError(null);
                }}
                disabled={busy}
              >
                {pools.map((pool) => (
                  <option key={pool.id} value={pool.id}>
                    {pool.name} · {formatNumber(pool.total_size, 0)} B
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => void refreshPools(selectedPoolId ?? undefined)}
                loading={loading}
                disabled={busy}
              >
                {loading ? null : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                Refresh
              </Button>
              <Button variant="primary" onClick={openCreateForm} disabled={busy}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New pool
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {loadError ? (
        <ErrorState
          title="Memory pools could not be refreshed"
          message={loadError}
          onRetry={() => void refreshPools(selectedPoolId ?? undefined)}
        />
      ) : null}

      {showCreate || pools.length === 0 ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Create a memory pool</CardTitle>
              <CardDescription>
                Choose the total size and allocation unit. Internal fragmentation is the unused
                remainder inside each rounded allocation.
              </CardDescription>
            </div>
            {pools.length > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setShowCreate(false)} disabled={creating}>
                Cancel
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Pool name" htmlFor="pool-name">
                <input
                  id="pool-name"
                  className={inputClassName}
                  value={poolName}
                  onChange={(event) => setPoolName(event.target.value)}
                  maxLength={64}
                  placeholder="main-pool"
                  disabled={creating}
                />
              </Field>
              <Field
                label="Total size (bytes)"
                htmlFor="pool-total-size"
                tooltip="The simulated physical memory pool size. The C++ allocator starts with one free block covering this range."
              >
                <input
                  id="pool-total-size"
                  type="number"
                  min={1}
                  step={1}
                  className={inputClassName}
                  value={Number.isFinite(totalSize) ? totalSize : ""}
                  onChange={(event) => setTotalSize(integerOrNaN(event.target.value))}
                  disabled={creating}
                />
              </Field>
              <Field
                label="Allocation unit (bytes)"
                htmlFor="pool-allocation-unit"
                hint="Allocations round up to a multiple of this value."
                tooltip="A request of 20 bytes with unit 16 allocates 32 bytes. The extra 12 bytes are internal fragmentation."
              >
                <input
                  id="pool-allocation-unit"
                  type="number"
                  min={1}
                  step={1}
                  className={inputClassName}
                  value={Number.isFinite(allocationUnit) ? allocationUnit : ""}
                  onChange={(event) => setAllocationUnit(integerOrNaN(event.target.value))}
                  disabled={creating}
                />
              </Field>
            </div>
            {createError ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {createError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void handleCreatePool()} loading={creating} disabled={creating}>
                {creating ? null : <Plus className="h-4 w-4" aria-hidden="true" />}
                Create pool
              </Button>
              {pools.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create a pool to unlock allocation, release and memory-map controls.
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {selectedPool ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Allocated"
              value={formatMemory(selectedPool.metrics.allocated)}
              hint={`${selectedPool.metrics.allocated_block_count} allocated block(s)`}
              icon={MemoryStick}
              tone="sky"
              tooltip="Sum of all allocated block sizes, including rounding to the allocation unit."
            />
            <StatCard
              label="Free"
              value={formatMemory(selectedPool.metrics.free)}
              hint={`${selectedPool.metrics.free_block_count} free block(s)`}
              icon={Layers}
              tone="emerald"
              tooltip="Sum of all free block sizes. Adjacent free blocks are merged when a process releases memory."
            />
            <StatCard
              label="Utilization"
              value={formatPercent(selectedPool.metrics.utilization)}
              hint={`${formatNumber(selectedPool.total_size, 0)} B total pool size`}
              icon={PieChart}
              tone="violet"
              tooltip="Allocated bytes divided by the total pool size."
            />
            <StatCard
              label="Largest free block"
              value={formatMemory(selectedPool.metrics.largest_free_block)}
              hint="Largest contiguous hole available"
              icon={Maximize2}
              tone="amber"
              tooltip="The biggest single contiguous free block. A request larger than this fails even when total free memory is larger."
            />
            <StatCard
              label="Internal fragmentation"
              value={formatMemory(selectedPool.metrics.internal_fragmentation)}
              hint="Unused bytes inside allocated blocks"
              icon={Split}
              tone="rose"
              tooltip="Sum over allocated blocks of (allocated size − requested size). It comes from rounding up to the allocation unit."
            />
            <StatCard
              label="External fragmentation"
              value={formatMemory(selectedPool.metrics.external_fragmentation)}
              hint="Free bytes outside the largest hole"
              icon={Split}
              tone="rose"
              tooltip="Total free memory minus the largest free block. This memory is free but split into smaller non-contiguous holes."
            />
            <StatCard
              label="Free blocks"
              value={formatNumber(selectedPool.metrics.free_block_count, 0)}
              hint="Contiguous free regions"
              icon={Boxes}
              tone="emerald"
            />
            <StatCard
              label="Allocated blocks"
              value={formatNumber(selectedPool.metrics.allocated_block_count, 0)}
              hint="Blocks currently owned by processes"
              icon={CheckCircle2}
              tone="sky"
            />
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Memory map</CardTitle>
                <CardDescription>
                  Current physical layout of “{selectedPool.name}”. Hover a block for details; the
                  table below lists the exact boundaries and internal fragmentation.
                </CardDescription>
              </div>
              <Badge tone="neutral">unit {formatMemory(selectedPool.allocation_unit)}</Badge>
            </CardHeader>
            <CardContent>
              <MemoryMap
                blocks={selectedPool.blocks}
                totalSize={selectedPool.total_size}
                allocationUnit={selectedPool.allocation_unit}
              />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Allocate memory</CardTitle>
                  <CardDescription>
                    Request a contiguous block. The chosen strategy searches the real free-block
                    list in the C++ allocator.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Process ID" htmlFor="allocate-process-id">
                    <input
                      id="allocate-process-id"
                      className={inputClassName}
                      value={processId}
                      onChange={(event) => setProcessId(event.target.value)}
                      maxLength={64}
                      placeholder="A"
                      disabled={busy}
                    />
                  </Field>
                  <Field label="Size (bytes)" htmlFor="allocate-size">
                    <input
                      id="allocate-size"
                      type="number"
                      min={1}
                      step={1}
                      className={inputClassName}
                      value={Number.isFinite(size) ? size : ""}
                      onChange={(event) => setSize(integerOrNaN(event.target.value))}
                      disabled={busy}
                    />
                  </Field>
                </div>
                <Field
                  label="Allocation strategy"
                  htmlFor="allocate-strategy"
                  hint={strategies.find((item) => item.id === strategy)?.description}
                  tooltip={strategies.find((item) => item.id === strategy)?.tradeoff}
                >
                  <select
                    id="allocate-strategy"
                    className={selectClassName}
                    value={strategy}
                    onChange={(event) => setStrategy(event.target.value as AllocationStrategy)}
                    disabled={busy}
                  >
                    <option value="first_fit">First Fit</option>
                    <option value="best_fit">Best Fit</option>
                    <option value="worst_fit">Worst Fit</option>
                  </select>
                </Field>
                <Button
                  onClick={() => void handleAllocate()}
                  loading={submitting === "allocate"}
                  disabled={busy}
                  size="lg"
                >
                  {submitting === "allocate" ? null : <Plus className="h-4 w-4" aria-hidden="true" />}
                  Allocate
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Release memory</CardTitle>
                  <CardDescription>
                    Release every block owned by a process. Adjacent free blocks merge immediately.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <Field
                  label="Process to release"
                  htmlFor="release-process-id"
                  hint={
                    allocatedProcessIds.length === 0
                      ? "No process currently owns memory in this pool."
                      : "Only processes with active blocks are listed."
                  }
                >
                  <select
                    id="release-process-id"
                    className={selectClassName}
                    value={releaseProcessId}
                    onChange={(event) => setReleaseProcessId(event.target.value)}
                    disabled={busy || allocatedProcessIds.length === 0}
                  >
                    {allocatedProcessIds.length === 0 ? (
                      <option value="">No allocated processes</option>
                    ) : (
                      allocatedProcessIds.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))
                    )}
                  </select>
                </Field>
                {operationError ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    {operationError}
                  </p>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => void handleRelease()}
                  loading={submitting === "release"}
                  disabled={busy || allocatedProcessIds.length === 0}
                  size="lg"
                >
                  {submitting === "release" ? null : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                  Release memory
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Allocation history</CardTitle>
                <CardDescription>
                  Recent allocation and release attempts for “{selectedPool.name}”, newest first.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setHistoryVersion((value) => value + 1)}
                loading={historyLoading}
              >
                {historyLoading ? null : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                Refresh
              </Button>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {history.length === 0 ? (
                <EmptyState
                  icon={HistoryIcon}
                  title="No operations for this pool yet"
                  description="Allocate or release memory to see attempts and results here."
                  className="border-0 py-6"
                />
              ) : (
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      <th scope="col" className="py-2 pr-3 font-semibold">Time</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Operation</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Process</th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">Request / released</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Strategy</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Result</th>
                      <th scope="col" className="py-2 text-right font-semibold">Allocated / free</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => {
                      const summary = item.summary;
                      const allocate = item.kind === "memory_allocate";
                      const success = Boolean(summary.success);
                      const amount = allocate
                        ? summaryNumber(summary, "size")
                        : summaryNumber(summary, "released_size");
                      const allocated = summaryNumber(summary, "allocated");
                      const free = summaryNumber(summary, "free");
                      return (
                        <tr
                          key={item.id}
                          className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                        >
                          <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                            {formatDateTime(item.created_at)}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge tone={allocate ? "info" : "neutral"}>
                              {allocate ? "Allocate" : "Release"}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                            {summaryText(summary, "process_id")}
                          </td>
                          <td className="numeric py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                            {amount === null ? "—" : formatNumber(amount, 0)}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                            {allocate ? summaryText(summary, "strategy").replace("_", " ") : "—"}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge tone={success ? "success" : "danger"}>
                              {success
                                ? allocate
                                  ? "Allocated"
                                  : "Released"
                                : summaryText(summary, "error_code")}
                            </Badge>
                          </td>
                          <td className="numeric py-2.5 text-right text-slate-600 dark:text-slate-300">
                            {allocated === null ? "—" : formatNumber(allocated, 0)} /{" "}
                            {free === null ? "—" : formatNumber(free, 0)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      ) : !loading && !loadError && pools.length === 0 ? (
        <EmptyState
          icon={MemoryStick}
          title="No memory pool yet"
          description="Use the form above to create your first pool. A pool starts as one free block covering the whole configured range."
        />
      ) : null}
    </div>
  );
}
