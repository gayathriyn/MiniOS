"use client";

import { AlertTriangle, Info, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { DeadlockResults } from "@/components/deadlock/DeadlockResults";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, inputClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/hooks/useToast";
import { api, getApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMs } from "@/lib/format";
import type { BankersResponse, DeadlockDetectionResponse } from "@/types/api";

type DeadlockMode = "detect" | "bankers";

interface DeadlockDraft {
  processNamesText: string;
  resourceNamesText: string;
  processes: string[];
  resources: string[];
  allocation: number[][];
  available: number[];
  request: number[][];
  maximum: number[][];
}

const DETECTION_EXAMPLE: DeadlockDraft = {
  processNamesText: "P0, P1, P2",
  resourceNamesText: "A, B",
  processes: ["P0", "P1", "P2"],
  resources: ["A", "B"],
  allocation: [
    [1, 0],
    [0, 1],
    [0, 0],
  ],
  available: [0, 0],
  request: [
    [0, 1],
    [1, 0],
    [0, 0],
  ],
  maximum: [
    [1, 1],
    [1, 1],
    [0, 0],
  ],
};

const BANKERS_EXAMPLE: DeadlockDraft = {
  processNamesText: "P0, P1, P2, P3, P4",
  resourceNamesText: "A, B, C",
  processes: ["P0", "P1", "P2", "P3", "P4"],
  resources: ["A", "B", "C"],
  allocation: [
    [0, 1, 0],
    [2, 0, 0],
    [3, 0, 2],
    [2, 1, 1],
    [0, 0, 2],
  ],
  available: [3, 3, 2],
  request: [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ],
  maximum: [
    [7, 5, 3],
    [3, 2, 2],
    [9, 0, 2],
    [2, 2, 2],
    [4, 3, 3],
  ],
};

const MAX_UNITS = 1_000_000_000_000;

function cloneDraft(draft: DeadlockDraft): DeadlockDraft {
  return {
    ...draft,
    processes: [...draft.processes],
    resources: [...draft.resources],
    allocation: draft.allocation.map((row) => [...row]),
    available: [...draft.available],
    request: draft.request.map((row) => [...row]),
    maximum: draft.maximum.map((row) => [...row]),
  };
}

function resizeMatrix(matrix: number[][], rows: number, columns: number): number[][] {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => matrix[row]?.[column] ?? 0),
  );
}

function resizeVector(vector: number[], length: number): number[] {
  return Array.from({ length }, (_, index) => vector[index] ?? 0);
}

function parseNames(
  text: string,
  label: "process" | "resource",
): { names: string[]; error: string | null } {
  const names = text
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) {
    return { names: [], error: `Enter at least one ${label} name.` };
  }
  if (names.length > 100) {
    return { names: [], error: `At most 100 ${label} names are allowed.` };
  }
  if (names.some((name) => name.length > 64)) {
    return { names: [], error: `Each ${label} name must be between 1 and 64 characters.` };
  }
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) {
      return { names: [], error: `${label} names must be unique. Duplicate: "${name}".` };
    }
    seen.add(name);
  }
  return { names, error: null };
}

function validateMatrix(
  matrix: number[][],
  rows: number,
  columns: number,
  label: string,
): string | null {
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const value = matrix[row]?.[column];
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > MAX_UNITS
      ) {
        return `${label} values must be whole numbers between 0 and 1,000,000,000,000.`;
      }
    }
  }
  return null;
}

function validateAvailable(available: number[], length: number): string | null {
  for (let index = 0; index < length; index += 1) {
    const value = available[index];
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > MAX_UNITS
    ) {
      return "Available values must be whole numbers between 0 and 1,000,000,000,000.";
    }
  }
  return null;
}

function parseCell(raw: string): number {
  return raw === "" ? Number.NaN : Number(raw);
}

const matrixInputClassName =
  "h-8 w-16 rounded-md border border-slate-300 bg-white px-1 text-center font-mono text-xs text-slate-950 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900";

export default function DeadlockPage() {
  const { pushToast } = useToast();

  const [mode, setMode] = useState<DeadlockMode>("detect");
  const [drafts, setDrafts] = useState<Record<DeadlockMode, DeadlockDraft>>({
    detect: cloneDraft(DETECTION_EXAMPLE),
    bankers: cloneDraft(BANKERS_EXAMPLE),
  });
  const [results, setResults] = useState<{
    detect: DeadlockDetectionResponse | null;
    bankers: BankersResponse | null;
  }>({ detect: null, bankers: null });
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [structureError, setStructureError] = useState<string | null>(null);

  const draft = drafts[mode];
  const result = results[mode];

  const updateDraft = (updater: (current: DeadlockDraft) => DeadlockDraft) => {
    setDrafts((previous) => ({ ...previous, [mode]: updater(previous[mode]) }));
  };

  const clearResult = () => {
    setResults((previous) => ({ ...previous, [mode]: null }));
    setRunError(null);
  };

  const switchMode = (next: DeadlockMode) => {
    if (running || next === mode) {
      return;
    }
    setMode(next);
    setRunError(null);
    setStructureError(null);
  };

  const handleNameTextChange = (
    field: "processNamesText" | "resourceNamesText",
    value: string,
  ) => {
    updateDraft((current) => ({ ...current, [field]: value }));
    setStructureError(null);
    clearResult();
  };

  const handleApplyNames = () => {
    const parsedProcesses = parseNames(draft.processNamesText, "process");
    if (parsedProcesses.error) {
      setStructureError(parsedProcesses.error);
      return;
    }
    const parsedResources = parseNames(draft.resourceNamesText, "resource");
    if (parsedResources.error) {
      setStructureError(parsedResources.error);
      return;
    }
    const processes = parsedProcesses.names;
    const resources = parsedResources.names;
    updateDraft((current) => ({
      ...current,
      processNamesText: processes.join(", "),
      resourceNamesText: resources.join(", "),
      processes,
      resources,
      allocation: resizeMatrix(current.allocation, processes.length, resources.length),
      request: resizeMatrix(current.request, processes.length, resources.length),
      maximum: resizeMatrix(current.maximum, processes.length, resources.length),
      available: resizeVector(current.available, resources.length),
    }));
    setStructureError(null);
    clearResult();
    pushToast({
      tone: "success",
      title: "Matrix structure updated",
      description: `${processes.length} process(es) × ${resources.length} resource type(s). Existing values were preserved.`,
    });
  };

  const loadExample = () => {
    const example = mode === "detect" ? DETECTION_EXAMPLE : BANKERS_EXAMPLE;
    setDrafts((previous) => ({ ...previous, [mode]: cloneDraft(example) }));
    setResults((previous) => ({ ...previous, [mode]: null }));
    setRunError(null);
    setStructureError(null);
    pushToast({
      tone: "success",
      title: "Example loaded",
      description:
        mode === "detect"
          ? "Deadlock example with 3 processes and 2 resource types."
          : "Classic Banker's safety example with 5 processes and 3 resource types.",
    });
  };

  const updateMatrixCell = (
    matrix: "allocation" | "request" | "maximum",
    rowIndex: number,
    columnIndex: number,
    raw: string,
  ) => {
    const value = parseCell(raw);
    updateDraft((current) => {
      const nextMatrix = current[matrix].map((row, rowCursor) =>
        rowCursor === rowIndex
          ? row.map((cell, columnCursor) => (columnCursor === columnIndex ? value : cell))
          : row,
      );
      const nextDraft: DeadlockDraft = { ...current };
      nextDraft[matrix] = nextMatrix;
      return nextDraft;
    });
    setStructureError(null);
    clearResult();
  };

  const updateAvailable = (index: number, raw: string) => {
    const value = parseCell(raw);
    updateDraft((current) => {
      const nextAvailable = current.available.map((cell, cursor) =>
        cursor === index ? value : cell,
      );
      return { ...current, available: nextAvailable };
    });
    setStructureError(null);
    clearResult();
  };

  const handleRun = async () => {
    const processCount = draft.processes.length;
    const resourceCount = draft.resources.length;
    const secondaryKey = mode === "detect" ? "request" : "maximum";
    const secondaryLabel = mode === "detect" ? "Request" : "Maximum";

    let validationError =
      validateMatrix(draft.allocation, processCount, resourceCount, "Allocation") ??
      validateMatrix(draft[secondaryKey], processCount, resourceCount, secondaryLabel) ??
      validateAvailable(draft.available, resourceCount);

    if (!validationError && mode === "bankers") {
      for (let row = 0; row < processCount && !validationError; row += 1) {
        for (let column = 0; column < resourceCount; column += 1) {
          if (draft.allocation[row][column] > draft.maximum[row][column]) {
            validationError = `Allocation for ${draft.processes[row]} exceeds its Maximum for resource ${draft.resources[column]}.`;
            break;
          }
        }
      }
    }

    if (validationError) {
      setRunError(validationError);
      return;
    }

    const currentMode = mode;
    const currentDraft = draft;
    setRunning(true);
    setRunError(null);
    setResults((previous) => ({ ...previous, [currentMode]: null }));

    try {
      if (currentMode === "detect") {
        const response = await api.detectDeadlock({
          processes: currentDraft.processes,
          resources: currentDraft.resources,
          allocation: currentDraft.allocation,
          request: currentDraft.request,
          available: currentDraft.available,
        });
        setResults((previous) => ({ ...previous, detect: response }));
        pushToast({
          tone: "success",
          title: "Deadlock detection complete",
          description: response.result.deadlocked
            ? `Deadlock detected among: ${response.result.deadlocked_processes.join(", ")} (${formatMs(response.duration_ms)}).`
            : `No deadlock detected (${formatMs(response.duration_ms)}).`,
        });
      } else {
        const response = await api.runBankers({
          processes: currentDraft.processes,
          resources: currentDraft.resources,
          allocation: currentDraft.allocation,
          maximum: currentDraft.maximum,
          available: currentDraft.available,
        });
        setResults((previous) => ({ ...previous, bankers: response }));
        pushToast({
          tone: "success",
          title: "Banker's safety check complete",
          description: response.result.safe
            ? `Safe state found (${formatMs(response.duration_ms)}).`
            : `Unsafe state: no complete safe sequence exists (${formatMs(response.duration_ms)}).`,
        });
      }
    } catch (caught) {
      const apiError = getApiError(caught);
      setRunError(apiError.message);
      pushToast({
        tone: "error",
        title: currentMode === "detect" ? "Deadlock detection failed" : "Banker's check failed",
        description: apiError.message,
      });
    } finally {
      setRunning(false);
    }
  };

  const secondaryKey = mode === "detect" ? "request" : "maximum";
  const secondaryLabel = mode === "detect" ? "Request" : "Maximum";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Deadlock Analysis"
        title="Deadlock analysis"
        description="Model processes and resource types, then run work-based deadlock detection with a resource-allocation graph or check whether a state is safe with Banker's algorithm."
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Deadlock analysis mode"
          className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <button
            type="button"
            aria-pressed={mode === "detect"}
            onClick={() => switchMode("detect")}
            disabled={running}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-60",
              mode === "detect"
                ? "bg-sky-600 text-white shadow-sm dark:bg-sky-500"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white",
            )}
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Deadlock detection
          </button>
          <button
            type="button"
            aria-pressed={mode === "bankers"}
            onClick={() => switchMode("bankers")}
            disabled={running}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-60",
              mode === "bankers"
                ? "bg-sky-600 text-white shadow-sm dark:bg-sky-500"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white",
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Banker&apos;s algorithm
          </button>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Each mode keeps its own matrix inputs and latest result, so you can switch without losing
          work.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs leading-relaxed text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" />
        <p>
          <strong>Unsafe state is not a confirmed deadlock.</strong> Deadlock detection finds
          processes that are stuck now: their pending requests cannot be met even after every
          finishable process releases its allocation. Banker&apos;s algorithm is a preventive safety
          check: an unsafe state means no completion order can guarantee every process its maximum
          claim. A deadlock may happen later, but it has not necessarily happened yet.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>
              {mode === "detect" ? "Deadlock detection input" : "Banker's algorithm input"}
            </CardTitle>
            <CardDescription>
              {mode === "detect"
                ? "Enter Allocation, Request and Available. Detection finishes any process whose Request fits in Work, then adds its Allocation to Work."
                : "Enter Allocation, Maximum and Available. Banker's computes Need = Maximum − Allocation and searches for a safe completion order."}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadExample} disabled={running}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {mode === "detect" ? "Load deadlock example" : "Load Banker's example"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start">
              <Field label="Process names" htmlFor="process-names">
                <input
                  id="process-names"
                  className={inputClassName}
                  value={draft.processNamesText}
                  onChange={(event) => handleNameTextChange("processNamesText", event.target.value)}
                  placeholder="P0, P1, P2"
                  disabled={running}
                />
              </Field>
              <Field label="Resource names" htmlFor="resource-names">
                <input
                  id="resource-names"
                  className={inputClassName}
                  value={draft.resourceNamesText}
                  onChange={(event) =>
                    handleNameTextChange("resourceNamesText", event.target.value)
                  }
                  placeholder="A, B, C"
                  disabled={running}
                />
              </Field>
              <div className="md:pt-[1.55rem]">
                <Button variant="outline" onClick={handleApplyNames} disabled={running}>
                  Apply names
                </Button>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Names are comma-separated (1–100 unique names, up to 64 characters each). After
              renaming or changing the count, click “Apply names” to resize the matrices. Existing
              values are kept and new cells start at 0.
            </p>
            {structureError ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {structureError}
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Matrices
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {draft.processes.length} process(es) × {draft.resources.length} resource type(s)
              </span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="border-collapse text-xs" data-testid="deadlock-matrix">
                <caption className="sr-only">
                  Allocation matrix and {secondaryLabel.toLowerCase()} matrix; values are editable
                </caption>
                <thead>
                  <tr>
                    <th
                      rowSpan={2}
                      scope="col"
                      className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400"
                    >
                      Process
                    </th>
                    <th
                      colSpan={Math.max(draft.resources.length, 1)}
                      scope="colgroup"
                      className="border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                    >
                      Allocation
                    </th>
                    <th
                      colSpan={Math.max(draft.resources.length, 1)}
                      scope="colgroup"
                      className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                    >
                      {secondaryLabel}
                    </th>
                  </tr>
                  <tr>
                    {draft.resources.map((resource) => (
                      <th
                        key={`alloc-head-${resource}`}
                        scope="col"
                        className="border-b border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400"
                      >
                        {resource}
                      </th>
                    ))}
                    {draft.resources.map((resource) => (
                      <th
                        key={`secondary-head-${resource}`}
                        scope="col"
                        className="border-b border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono text-[11px] font-semibold text-slate-500 last:border-r-0 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400"
                      >
                        {resource}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {draft.processes.map((process, rowIndex) => (
                    <tr
                      key={process}
                      className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                    >
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-1.5 text-left font-mono text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {process}
                      </th>
                      {draft.resources.map((resource, columnIndex) => {
                        const value = draft.allocation[rowIndex]?.[columnIndex] ?? 0;
                        return (
                          <td
                            key={`alloc-${process}-${resource}`}
                            className="border-r border-slate-100 px-1.5 py-1 dark:border-slate-800/70"
                          >
                            <input
                              type="number"
                              min={0}
                              step={1}
                              inputMode="numeric"
                              aria-label={`Allocation for process ${process}, resource ${resource}`}
                              data-testid={`allocation-${rowIndex}-${columnIndex}`}
                              className={matrixInputClassName}
                              value={Number.isFinite(value) ? value : ""}
                              onChange={(event) =>
                                updateMatrixCell(
                                  "allocation",
                                  rowIndex,
                                  columnIndex,
                                  event.target.value,
                                )
                              }
                              disabled={running}
                            />
                          </td>
                        );
                      })}
                      {draft.resources.map((resource, columnIndex) => {
                        const value = draft[secondaryKey][rowIndex]?.[columnIndex] ?? 0;
                        return (
                          <td
                            key={`secondary-${process}-${resource}`}
                            className="border-r border-slate-100 px-1.5 py-1 last:border-r-0 dark:border-slate-800/70"
                          >
                            <input
                              type="number"
                              min={0}
                              step={1}
                              inputMode="numeric"
                              aria-label={`${secondaryLabel} for process ${process}, resource ${resource}`}
                              data-testid={`${secondaryKey}-${rowIndex}-${columnIndex}`}
                              className={matrixInputClassName}
                              value={Number.isFinite(value) ? value : ""}
                              onChange={(event) =>
                                updateMatrixCell(
                                  secondaryKey,
                                  rowIndex,
                                  columnIndex,
                                  event.target.value,
                                )
                              }
                              disabled={running}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Available resources
            </h3>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {draft.resources.map((resource, index) => {
                const value = draft.available[index] ?? 0;
                return (
                  <Field key={resource} label={`Available ${resource}`} htmlFor={`available-${index}`}>
                    <input
                      id={`available-${index}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      aria-label={`Available units of resource ${resource}`}
                      data-testid={`available-${index}`}
                      className={inputClassName}
                      value={Number.isFinite(value) ? value : ""}
                      onChange={(event) => updateAvailable(index, event.target.value)}
                      disabled={running}
                    />
                  </Field>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {mode === "detect"
                ? "Detection starts with Work = Available and scans for any unfinished process whose Request ≤ Work. When found, that process finishes and its Allocation is added to Work."
                : "Banker's starts with Work = Available. A process can finish when Need ≤ Work; its Allocation is then added to Work. Allocation must never exceed Maximum for any resource."}
            </p>
          </div>

          {runError ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {runError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void handleRun()} loading={running} disabled={running} size="lg">
              {running ? null : <Play className="h-4 w-4" aria-hidden="true" />}
              {mode === "detect" ? "Run detection" : "Run Banker's safety check"}
            </Button>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Every run is executed by the C++ engine and recorded in simulation history.
            </p>
          </div>
        </CardContent>
      </Card>

      {running ? (
        <div className="space-y-4" role="status" aria-label="Running deadlock analysis">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <div className="grid gap-4 md:grid-cols-3">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-2xl" />
          <span className="sr-only">Running analysis…</span>
        </div>
      ) : result && mode === "detect" ? (
        <DeadlockResults
          mode="detect"
          response={result as DeadlockDetectionResponse}
          processes={draft.processes}
          resources={draft.resources}
        />
      ) : result && mode === "bankers" ? (
        <DeadlockResults
          mode="bankers"
          response={result as BankersResponse}
          processes={draft.processes}
          resources={draft.resources}
        />
      ) : !runError ? (
        <EmptyState
          icon={ShieldCheck}
          title="No deadlock analysis yet"
          description={
            mode === "detect"
              ? "Review the matrices and select “Run detection” to see the verdict, work trace, cycle report and resource-allocation graph."
              : "Review the matrices and select “Run Banker's safety check” to see whether a safe sequence exists, plus the Need matrix and work trace."
          }
        />
      ) : null}
    </div>
  );
}
