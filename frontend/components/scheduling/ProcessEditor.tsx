"use client";

import { Plus, RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { tableInputClassName } from "@/components/ui/Field";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { createNewProcess } from "@/lib/scheduling";
import type { ProcessInput } from "@/types/api";

function numberValue(value: number): number | "" {
  return Number.isFinite(value) ? value : "";
}

function parseNumber(value: string): number {
  return value === "" ? Number.NaN : Number(value);
}

export function ProcessEditor({
  processes,
  onChange,
  errors = {},
  disabled = false,
  onLoadExample,
}: {
  processes: ProcessInput[];
  onChange: (processes: ProcessInput[]) => void;
  errors?: Record<number, string>;
  disabled?: boolean;
  onLoadExample: () => void;
}) {
  const update = (index: number, patch: Partial<ProcessInput>) => {
    onChange(processes.map((process, i) => (i === index ? { ...process, ...patch } : process)));
  };

  const addProcess = () => {
    onChange([...processes, createNewProcess(processes)]);
  };

  const removeProcess = (index: number) => {
    onChange(processes.filter((_, i) => i !== index));
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Workload</CardTitle>
          <CardDescription>
            Edit process arrivals, burst times and priorities. Lower priority numbers run first
            for priority schedulers.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onLoadExample} disabled={disabled}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Load example
          </Button>
          <Button variant="primary" size="sm" onClick={addProcess} disabled={disabled}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add process
          </Button>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {processes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No processes yet. Use “Add process” or “Load example” to build a workload.
          </p>
        ) : (
          <table className="w-full min-w-[620px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <th scope="col" className="pb-2 pr-3 font-semibold">
                  Process ID
                </th>
                <th scope="col" className="pb-2 pr-3 font-semibold">
                  Arrival time
                </th>
                <th scope="col" className="pb-2 pr-3 font-semibold">
                  Burst time
                </th>
                <th scope="col" className="pb-2 pr-3 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    Priority
                    <Tooltip
                      text="Lower numeric values mean higher priority. Ties break by arrival time and then input order."
                      label="About priority"
                    />
                  </span>
                </th>
                <th scope="col" className="pb-2 text-right font-semibold">
                  Remove
                </th>
              </tr>
            </thead>
            <tbody>
              {processes.map((process, index) => {
                const error = errors[index];
                return (
                  <tr key={`${index}-${process.id}`} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                    <td className="py-2 pr-3 align-top">
                      <input
                        aria-label={`Process ${index + 1} ID`}
                        aria-invalid={Boolean(error)}
                        className={cn(tableInputClassName, "min-w-[96px]", error && "border-rose-400")}
                        value={process.id}
                        onChange={(event) => update(index, { id: event.target.value })}
                        disabled={disabled}
                        maxLength={64}
                        placeholder={`P${index + 1}`}
                      />
                    </td>
                    <td className="py-2 pr-3 align-top">
                      <input
                        aria-label={`Process ${index + 1} arrival time`}
                        type="number"
                        min={0}
                        step={1}
                        className={cn(tableInputClassName, "w-24", error && "border-rose-400")}
                        value={numberValue(process.arrival_time)}
                        onChange={(event) =>
                          update(index, { arrival_time: parseNumber(event.target.value) })
                        }
                        disabled={disabled}
                      />
                    </td>
                    <td className="py-2 pr-3 align-top">
                      <input
                        aria-label={`Process ${index + 1} burst time`}
                        type="number"
                        min={1}
                        step={1}
                        className={cn(tableInputClassName, "w-24", error && "border-rose-400")}
                        value={numberValue(process.burst_time)}
                        onChange={(event) =>
                          update(index, { burst_time: parseNumber(event.target.value) })
                        }
                        disabled={disabled}
                      />
                    </td>
                    <td className="py-2 pr-3 align-top">
                      <input
                        aria-label={`Process ${index + 1} priority`}
                        type="number"
                        step={1}
                        className={cn(tableInputClassName, "w-24", error && "border-rose-400")}
                        value={numberValue(process.priority)}
                        onChange={(event) =>
                          update(index, { priority: parseNumber(event.target.value) })
                        }
                        disabled={disabled}
                      />
                    </td>
                    <td className="py-2 text-right align-top">
                      <button
                        type="button"
                        onClick={() => removeProcess(index)}
                        disabled={disabled || processes.length <= 1}
                        title={
                          processes.length <= 1
                            ? "At least one process is required."
                            : `Remove process ${process.id || index + 1}`
                        }
                        aria-label={`Remove process ${process.id || index + 1}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {Object.entries(errors).map(([index, message]) => (
                <tr key={`error-${index}`}>
                  <td colSpan={5} className="px-0 pb-2 pt-1">
                    <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      Row {Number(index) + 1}: {message}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
