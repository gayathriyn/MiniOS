"use client";

import { GitCompareArrows, Play } from "lucide-react";
import { useEffect, useState } from "react";

import { ComparisonPanel } from "@/components/scheduling/ComparisonPanel";
import { ProcessEditor } from "@/components/scheduling/ProcessEditor";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, inputClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { usePreferences } from "@/hooks/usePreferences";
import { useToast } from "@/hooks/useToast";
import { api, getApiError } from "@/lib/api";
import { formatMs } from "@/lib/format";
import {
  ALGORITHM_LABELS,
  SCHEDULING_ALGORITHMS,
  cloneExampleProcesses,
  validateProcesses,
  validateQuantum,
  type ProcessValidationResult,
} from "@/lib/scheduling";
import type {
  ProcessInput,
  ScheduleComparisonResponse,
  SchedulingAlgorithm,
} from "@/types/api";

const EMPTY_VALIDATION: ProcessValidationResult = {
  valid: true,
  rowErrors: {},
  message: null,
};

const PREEMPTIVE: Record<SchedulingAlgorithm, boolean> = {
  fcfs: false,
  sjf: false,
  srtf: true,
  round_robin: true,
  priority_non_preemptive: false,
  priority_preemptive: true,
};

export default function ComparePage() {
  const { preferences, loaded } = usePreferences();
  const { pushToast } = useToast();

  const [processes, setProcesses] = useState<ProcessInput[]>(() => cloneExampleProcesses());
  const [selected, setSelected] = useState<SchedulingAlgorithm[]>([...SCHEDULING_ALGORITHMS]);
  const [quantum, setQuantum] = useState(2);
  const [validation, setValidation] = useState<ProcessValidationResult>(EMPTY_VALIDATION);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [result, setResult] = useState<ScheduleComparisonResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (loaded) {
      setQuantum(preferences.defaultQuantum);
    }
  }, [loaded, preferences.defaultQuantum]);

  const toggleAlgorithm = (algorithm: SchedulingAlgorithm) => {
    setSelectionError(null);
    setResult(null);
    setError(null);
    setSelected((current) =>
      current.includes(algorithm)
        ? current.filter((item) => item !== algorithm)
        : [...current, algorithm],
    );
  };

  const selectAll = () => {
    setSelected([...SCHEDULING_ALGORITHMS]);
    setSelectionError(null);
    setResult(null);
    setError(null);
  };

  const handleRun = async () => {
    const processResult = validateProcesses(processes);
    const quantumError = validateQuantum(quantum, "round_robin");
    setValidation(processResult);
    setSelectionError(
      selected.length === 0
        ? "Select at least one algorithm to compare."
        : quantumError ?? null,
    );
    if (!processResult.valid || selected.length === 0 || quantumError) {
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const ordered = SCHEDULING_ALGORITHMS.filter((algorithm) => selected.includes(algorithm));
      const response = await api.compareSchedules({
        algorithms: ordered,
        quantum,
        processes: processes.map((process) => ({ ...process, id: process.id.trim() })),
      });
      setResult(response);
      pushToast({
        tone: "success",
        title: "Comparison complete",
        description: `${response.results.length} algorithms ran in ${formatMs(response.duration_ms)}.`,
      });
    } catch (caught) {
      const apiError = getApiError(caught);
      setError(apiError.message);
      pushToast({ tone: "error", title: "Comparison failed", description: apiError.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Algorithm Comparison"
        title="Compare scheduling algorithms"
        description="Run several scheduling algorithms against the exact same process workload and compare their real waiting, turnaround, response, utilization and context-switch results."
      />

      <ProcessEditor
        processes={processes}
        onChange={(next) => {
          setProcesses(next);
          setValidation(EMPTY_VALIDATION);
          setResult(null);
          setError(null);
        }}
        errors={validation.rowErrors}
        disabled={loading}
        onLoadExample={() => {
          setProcesses(cloneExampleProcesses());
          setValidation(EMPTY_VALIDATION);
          setResult(null);
          setError(null);
        }}
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Algorithms to run</CardTitle>
            <CardDescription>
              Select at least one algorithm. Round Robin uses the quantum below; other algorithms
              ignore it.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={selectAll} disabled={loading}>
            Select all six
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SCHEDULING_ALGORITHMS.map((algorithm) => {
              const checked = selected.includes(algorithm);
              return (
                <label
                  key={algorithm}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                    checked
                      ? "border-sky-300 bg-sky-50/70 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60"
                  } ${loading ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 dark:border-slate-600 dark:bg-slate-950"
                    checked={checked}
                    onChange={() => toggleAlgorithm(algorithm)}
                    disabled={loading}
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold">{ALGORITHM_LABELS[algorithm]}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                      {PREEMPTIVE[algorithm] ? "Preemptive" : "Non-preemptive"}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field
              label="Round Robin quantum"
              htmlFor="compare-quantum"
              className="sm:w-56"
              hint="Applied only to Round Robin."
            >
              <input
                id="compare-quantum"
                type="number"
                min={1}
                step={1}
                className={inputClassName}
                value={Number.isFinite(quantum) ? quantum : ""}
                onChange={(event) => {
                  setQuantum(event.target.value === "" ? Number.NaN : Number(event.target.value));
                  setResult(null);
                  setError(null);
                }}
                disabled={loading}
              />
            </Field>
            <Button
              size="lg"
              onClick={() => void handleRun()}
              loading={loading}
              disabled={loading}
              className="sm:mb-0"
            >
              {loading ? null : <Play className="h-4 w-4" aria-hidden="true" />}
              Run comparison
            </Button>
          </div>

          {validation.message ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {validation.message}
            </p>
          ) : null}
          {selectionError ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {selectionError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {error ? (
        <ErrorState
          title="The comparison could not be completed"
          message={error}
          onRetry={() => void handleRun()}
        />
      ) : null}

      {result ? (
        <ComparisonPanel
          results={result.results}
          simulationId={result.simulation_id}
          durationMs={result.duration_ms}
        />
      ) : !error ? (
        <EmptyState
          icon={GitCompareArrows}
          title="No comparison results yet"
          description="Choose the algorithms you want to compare and select “Run comparison”. Each result comes from a separate run of the C++ engine on the same workload."
        />
      ) : null}
    </div>
  );
}
