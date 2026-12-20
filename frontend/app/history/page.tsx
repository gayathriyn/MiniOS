"use client";

import { Download, History as HistoryIcon, RefreshCw, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ExportButtons } from "@/components/ui/ExportButtons";
import { Field, selectClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { api, getApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime, formatMs, formatNumber } from "@/lib/format";
import {
  SIMULATION_KINDS,
  simulationKindLabel,
  simulationKindTone,
} from "@/lib/simulations";
import type { SimulationDetail, SimulationSummary } from "@/types/api";

const PAGE_SIZE = 10;

const linkButtonClass =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white dark:focus-visible:ring-offset-slate-950";

function labelize(key: string): string {
  const text = key.replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : key;
}

function formatSummaryValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "[]";
    }
    if (value.every((item) => typeof item === "string" || typeof item === "number")) {
      return value.join(", ");
    }
    return JSON.stringify(value);
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

export default function HistoryPage() {
  const [items, setItems] = useState<SimulationSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [kindFilter, setKindFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SimulationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRequestRef = useRef(0);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .listSimulations({
        kind: kindFilter || undefined,
        limit: PAGE_SIZE,
        offset,
      })
      .then((response) => {
        if (!cancelled) {
          setItems(response.items);
          setTotal(response.total);
          setLoadedOnce(true);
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
  }, [kindFilter, offset, version]);

  const closeDetail = useCallback(() => {
    detailRequestRef.current += 1;
    setDetailOpen(false);
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
  }, []);

  const openDetail = useCallback(async (simulationId: string) => {
    const requestId = detailRequestRef.current + 1;
    detailRequestRef.current = requestId;
    setSelectedId(simulationId);
    setDetailOpen(true);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await api.getSimulation(simulationId);
      if (detailRequestRef.current === requestId) {
        setDetail(response);
      }
    } catch (caught) {
      if (detailRequestRef.current === requestId) {
        setDetailError(getApiError(caught).message);
      }
    } finally {
      if (detailRequestRef.current === requestId) {
        setDetailLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const requestedId = new URLSearchParams(window.location.search).get("simulation");
    if (requestedId) {
      void openDetail(requestedId);
    }
  }, [openDetail]);

  useEffect(() => {
    if (!detailOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeDetail();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 0);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
    };
  }, [detailOpen, closeDetail]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Simulation History"
        title="Simulation history"
        description="Browse every simulation stored in the MiniOS database, inspect its recorded inputs and engine results, and export individual runs or the filtered history."
        actions={
          <>
            <a
              className={linkButtonClass}
              href={api.exportHistoryUrl("json", kindFilter || undefined)}
              download
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export history JSON
            </a>
            <a
              className={linkButtonClass}
              href={api.exportHistoryUrl("csv", kindFilter || undefined)}
              download
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export history CSV
            </a>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-end sm:justify-between">
          <Field
            label="Simulation kind"
            htmlFor="history-kind"
            className="sm:w-72"
            hint="Filters both the table and the history export links."
          >
            <select
              id="history-kind"
              className={selectClassName}
              value={kindFilter}
              onChange={(event) => {
                setKindFilter(event.target.value);
                setOffset(0);
              }}
            >
              <option value="">All simulation kinds</option>
              {SIMULATION_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {simulationKindLabel(kind)}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
              {total === 0 ? "No runs" : `${rangeStart}–${rangeEnd} of ${formatNumber(total, 0)}`}
            </span>
            <Button
              variant="outline"
              onClick={() => setVersion((value) => value + 1)}
              loading={loading}
            >
              {loading ? null : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && !loading ? (
        <ErrorState
          title="Simulation history could not be loaded"
          message={error}
          onRetry={() => setVersion((value) => value + 1)}
        />
      ) : null}

      {!loadedOnce && loading ? (
        <PageSkeleton />
      ) : error && items.length === 0 ? null : (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Stored simulations</CardTitle>
              <CardDescription>
                Newest runs first. Select “View” to inspect the full input, summary and result JSON.
              </CardDescription>
            </div>
            <Badge tone="neutral">
              {formatNumber(total, 0)} run{total === 1 ? "" : "s"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading && items.length === 0 ? (
              <TableSkeleton rows={6} />
            ) : items.length === 0 ? (
              <EmptyState
                icon={HistoryIcon}
                title={kindFilter ? "No simulations match this filter" : "No simulations recorded yet"}
                description={
                  kindFilter
                    ? "Choose another simulation kind or clear the filter to see all stored runs."
                    : "Run any lab simulation and it will be stored here automatically."
                }
                className="border-0 py-6"
                action={
                  kindFilter ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setKindFilter("");
                        setOffset(0);
                      }}
                    >
                      Clear filter
                    </Button>
                  ) : (
                    <Link href="/scheduling" className={linkButtonClass}>
                      Open CPU Scheduling Lab
                    </Link>
                  )
                }
              />
            ) : (
              <>
                <div
                  className={cn(
                    "overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800",
                    loading && "opacity-60",
                  )}
                  aria-busy={loading}
                >
                  <table className="w-full min-w-[720px] border-collapse text-left text-xs" data-testid="history-table">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                        <th scope="col" className="px-3 py-2.5 font-semibold">Time</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Kind</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Simulation</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">Engine time</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr
                          key={item.id}
                          className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                        >
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-500 dark:text-slate-400">
                            {formatDateTime(item.created_at)}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge tone={simulationKindTone(item.kind)}>
                              {simulationKindLabel(item.kind)}
                            </Badge>
                          </td>
                          <td className="max-w-[22rem] px-3 py-2.5">
                            <span className="block truncate font-medium text-slate-900 dark:text-slate-100">
                              {item.title}
                            </span>
                            <span className="mt-0.5 block truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                              {item.id}
                            </span>
                          </td>
                          <td className="numeric whitespace-nowrap px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                            {formatMs(item.duration_ms)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void openDetail(item.id)}
                              aria-label={`View simulation: ${item.title}`}
                            >
                              View
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Page {currentPage} of {totalPages} · showing {rangeStart}–{rangeEnd} of{" "}
                    {formatNumber(total, 0)} run(s)
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={offset === 0 || loading}
                      onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={offset + PAGE_SIZE >= total || loading}
                      onClick={() => setOffset(offset + PAGE_SIZE)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {detailOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close simulation details"
            className="absolute inset-0 cursor-default bg-slate-950/60 backdrop-blur-sm"
            onClick={closeDetail}
            tabIndex={-1}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="simulation-detail-title"
            className="relative z-10 flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h2
                  id="simulation-detail-title"
                  className="truncate text-base font-bold text-slate-950 dark:text-white"
                >
                  {detail?.title ?? "Simulation details"}
                </h2>
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  {selectedId}
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeDetail}
                aria-label="Close simulation details"
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto px-5 py-4" data-testid="simulation-detail">
              {detailLoading ? (
                <TableSkeleton rows={6} />
              ) : detailError ? (
                <ErrorState
                  title="Simulation details could not be loaded"
                  message={detailError}
                  onRetry={() => {
                    if (selectedId) {
                      void openDetail(selectedId);
                    }
                  }}
                />
              ) : detail ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={simulationKindTone(detail.kind)}>
                      {simulationKindLabel(detail.kind)}
                    </Badge>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateTime(detail.created_at)} · engine time {formatMs(detail.duration_ms)}
                      {detail.engine_version ? ` · engine v${detail.engine_version}` : ""}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Summary
                    </p>
                    <ExportButtons simulationId={detail.id} />
                  </div>

                  {Object.keys(detail.summary).length > 0 ? (
                    <dl className="grid gap-2 sm:grid-cols-2">
                      {Object.entries(detail.summary).map(([key, value]) => (
                        <div
                          key={key}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40"
                        >
                          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            {labelize(key)}
                          </dt>
                          <dd className="mt-0.5 break-words text-xs font-medium text-slate-900 dark:text-slate-100">
                            {formatSummaryValue(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}

                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Input
                    </p>
                    <pre className="max-h-64 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                      {JSON.stringify(detail.input, null, 2)}
                    </pre>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Engine result
                    </p>
                    <pre className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                      {JSON.stringify(detail.result, null, 2)}
                    </pre>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
