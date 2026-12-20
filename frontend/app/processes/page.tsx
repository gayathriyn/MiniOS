"use client";

import { Activity, Info, Plus, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import { LifecycleDiagram } from "@/components/process/LifecycleDiagram";
import { ProcessDetailPanel } from "@/components/process/ProcessDetailPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, inputClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/hooks/useToast";
import { api, getApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMs } from "@/lib/format";
import { ACTION_LABELS, PROCESS_STATES, stateBadgeTone } from "@/lib/process";
import type {
  ProcessAction,
  ProcessDetail,
  ProcessState,
  ProcessSummary,
} from "@/types/api";

function toSummary(process: ProcessDetail): ProcessSummary {
  return {
    id: process.id,
    name: process.name,
    state: process.state,
    priority: process.priority,
    created_at: process.created_at,
    updated_at: process.updated_at,
  };
}

export default function ProcessesPage() {
  const { pushToast } = useToast();

  const [processes, setProcesses] = useState<ProcessSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [detail, setDetail] = useState<ProcessDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailVersion, setDetailVersion] = useState(0);

  const [name, setName] = useState("worker-1");
  const [priority, setPriority] = useState(0);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [submitting, setSubmitting] = useState<ProcessAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshProcesses = useCallback(async (preferredId?: string) => {
    setListLoading(true);
    setListError(null);
    try {
      const list = await api.listProcesses();
      setProcesses(list);
      setSelectedId((current) => {
        const candidate = preferredId ?? current;
        if (candidate && list.some((process) => process.id === candidate)) {
          return candidate;
        }
        return list[0]?.id ?? null;
      });
    } catch (caught) {
      setListError(getApiError(caught).message);
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProcesses();
  }, [refreshProcesses]);

  useEffect(() => {
    let cancelled = false;
    setActionError(null);
    if (!selectedId) {
      setDetail(null);
      setDetailLoading(false);
      setDetailError(null);
      return;
    }
    setDetail(null);
    setDetailLoading(true);
    setDetailError(null);
    api
      .getProcess(selectedId)
      .then((process) => {
        if (!cancelled) {
          setDetail(process);
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setDetailError(getApiError(caught).message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDetailLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, detailVersion]);

  const counts = useMemo(() => {
    const result: Record<ProcessState, number> = {
      NEW: 0,
      READY: 0,
      RUNNING: 0,
      WAITING: 0,
      TERMINATED: 0,
    };
    for (const process of processes) {
      result[process.state] += 1;
    }
    return result;
  }, [processes]);

  const handleCreate = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 64) {
      setCreateError("Process name must be between 1 and 64 characters.");
      return;
    }
    if (!Number.isInteger(priority) || priority < -1_000_000_000 || priority > 1_000_000_000) {
      setCreateError("Priority must be an integer between -1,000,000,000 and 1,000,000,000.");
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const response = await api.createProcess({ name: trimmedName, priority });
      const summary = toSummary(response.process);
      setProcesses((current) => [summary, ...current.filter((item) => item.id !== summary.id)]);
      setSelectedId(summary.id);
      setActionError(null);
      pushToast({
        tone: "success",
        title: "Process created",
        description: `${trimmedName} is simulated in state NEW (${formatMs(response.duration_ms)}).`,
      });
    } catch (caught) {
      const apiError = getApiError(caught);
      setCreateError(apiError.message);
      pushToast({ tone: "error", title: "Process creation failed", description: apiError.message });
    } finally {
      setCreating(false);
    }
  };

  const handleTransition = async (action: ProcessAction) => {
    if (!detail) {
      return;
    }
    const previousState = detail.state;
    setSubmitting(action);
    setActionError(null);
    try {
      const response = await api.transitionProcess(detail.id, action);
      setDetail(response.process);
      setProcesses((current) =>
        current.map((item) =>
          item.id === response.process.id ? toSummary(response.process) : item,
        ),
      );
      pushToast({
        tone: "success",
        title: `${ACTION_LABELS[action]} applied`,
        description: `${response.process.name} moved from ${previousState} to ${response.process.state}.`,
      });
    } catch (caught) {
      const apiError = getApiError(caught);
      setActionError(apiError.message);
      pushToast({
        tone: "error",
        title: "Transition rejected",
        description: apiError.message,
      });
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Process Management"
        title="Process lifecycle simulator"
        description="Create simulated processes and move them through NEW, READY, RUNNING, WAITING and TERMINATED. Every transition is validated by the C++ engine and recorded in event history."
      />

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs leading-relaxed text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" />
        <p>
          <strong>Simulation only.</strong> MiniOS manages rows in its own database that represent
          processes. It never creates, suspends, blocks or terminates processes on the host operating
          system.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Create process</CardTitle>
              <CardDescription>
                A new simulated process always starts in state NEW.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={(event) => void handleCreate(event)} noValidate>
              <Field label="Process name" htmlFor="process-name">
                <input
                  id="process-name"
                  className={inputClassName}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={64}
                  placeholder="worker-1"
                  disabled={creating}
                />
              </Field>
              <Field
                label="Priority"
                htmlFor="process-priority"
                hint="Lower numeric values mean higher priority."
                tooltip="Priority is stored with the simulated process and shown in the list. Lifecycle transitions do not depend on priority."
              >
                <input
                  id="process-priority"
                  type="number"
                  step={1}
                  className={inputClassName}
                  value={Number.isFinite(priority) ? priority : ""}
                  onChange={(event) =>
                    setPriority(event.target.value === "" ? Number.NaN : Number(event.target.value))
                  }
                  disabled={creating}
                />
              </Field>
              {createError ? (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  {createError}
                </p>
              ) : null}
              <Button type="submit" loading={creating} disabled={creating} className="w-full">
                {creating ? null : <Plus className="h-4 w-4" aria-hidden="true" />}
                Create process
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Lifecycle visualization</CardTitle>
              <CardDescription>
                State machine for simulated processes. The selected process&apos;s current state is
                highlighted.
              </CardDescription>
            </div>
            {detail ? (
              <Badge tone={stateBadgeTone(detail.state)}>
                {detail.name}: {detail.state}
              </Badge>
            ) : (
              <Badge tone="neutral">No process selected</Badge>
            )}
          </CardHeader>
          <CardContent>
            <LifecycleDiagram activeState={detail?.state ?? null} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Simulated processes</CardTitle>
              <CardDescription>
                {processes.length} process{processes.length === 1 ? "" : "es"} stored in the MiniOS
                database.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refreshProcesses(selectedId ?? undefined)}
              loading={listLoading}
            >
              {listLoading ? null : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              Refresh
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {PROCESS_STATES.map((state) => (
                <Badge key={state} tone={stateBadgeTone(state)}>
                  {state}: {counts[state]}
                </Badge>
              ))}
            </div>

            {listError ? (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <span className="min-w-0 break-words">{listError}</span>
                <button
                  type="button"
                  className="shrink-0 font-semibold underline underline-offset-2"
                  onClick={() => void refreshProcesses(selectedId ?? undefined)}
                >
                  Retry
                </button>
              </div>
            ) : null}

            {listLoading && processes.length === 0 ? (
              <TableSkeleton rows={5} />
            ) : processes.length === 0 && !listError ? (
              <EmptyState
                icon={Activity}
                title="No simulated processes yet"
                description="Create a process with the form above. It will start in NEW and you can then walk it through the lifecycle."
                className="border-0 py-6"
              />
            ) : (
              <ul className="max-h-[30rem] space-y-2 overflow-y-auto pr-1" data-testid="process-list">
                {processes.map((process) => {
                  const selected = process.id === selectedId;
                  return (
                    <li key={process.id}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          if (!selected) {
                            setSelectedId(process.id);
                            setActionError(null);
                          }
                        }}
                        className={cn(
                          "w-full rounded-xl border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
                          selected
                            ? "border-sky-300 bg-sky-50 shadow-sm dark:border-sky-700 dark:bg-sky-950/50"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 dark:hover:bg-slate-800/60",
                        )}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {process.name}
                          </span>
                          <Badge tone={stateBadgeTone(process.state)}>{process.state}</Badge>
                        </span>
                        <span className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate font-mono">{process.id.slice(0, 8)}</span>
                          <span>priority {process.priority}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="min-w-0">
          {detailLoading && !detail ? (
            <CardSkeleton lines={7} />
          ) : detailError ? (
            <ErrorState
              title="The selected process could not be loaded"
              message={detailError}
              onRetry={() => setDetailVersion((value) => value + 1)}
            />
          ) : detail ? (
            <ProcessDetailPanel
              detail={detail}
              submitting={submitting}
              actionError={actionError}
              onAction={(action) => void handleTransition(action)}
            />
          ) : (
            <EmptyState
              icon={Activity}
              title="No process selected"
              description="Select a simulated process from the list to inspect its current state, perform valid transitions and review its event history."
            />
          )}
        </div>
      </div>
    </div>
  );
}
