"use client";

import {
  AlertTriangle,
  Cpu,
  GitCompareArrows,
  Play,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ComparisonPanel } from "@/components/scheduling/ComparisonPanel";
import { ProcessEditor } from "@/components/scheduling/ProcessEditor";
import { ScheduleResults } from "@/components/scheduling/ScheduleResults";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, inputClassName, selectClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tooltip } from "@/components/ui/Tooltip";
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
  AlgorithmInfo,
  ProcessInput,
  ScheduleComparisonResponse,
  ScheduleRunResponse,
  SchedulingAlgorithm,
} from "@/types/api";

const EMPTY_VALIDATION: ProcessValidationResult = {
  valid: true,
  rowErrors: {},
  message: null,
};

export default function SchedulingPage() {
  const { preferences, loaded } = usePreferences();
  const { pushToast } = useToast();

  const [processes, setProcesses] = useState<ProcessInput[]>(() => cloneExampleProcesses());
  const [algorithm, setAlgorithm] = useState<SchedulingAlgorithm>("fcfs");
  const [quantum, setQuantum] = useState(2);
  const [algorithms, setAlgorithms] = useState<AlgorithmInfo[]>([]);
  const [algorithmsError, setAlgorithmsError] = useState<string | null>(null);
  const [validation, setValidation] = useState<ProcessValidationResult>(EMPTY_VALIDATION);
  const [run, setRun] = useState<ScheduleRunResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [comparison, setComparison] = useState<ScheduleComparisonResponse | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);

  const busy = running || comparing;

  useEffect(() => {
    if (loaded) {
      setQuantum(preferences.defaultQuantum);
    }
  }, [loaded, preferences.defaultQuantum]);

  const loadAlgorithms = useCallback(async () => {
    setAlgorithmsError(null);
    try {
      setAlgorithms(await api.listSchedulingAlgorithms());
    } catch (error) {
      setAlgorithmsError(getApiError(error).message);
    }
  }, []);

  useEffect(() => {
    void loadAlgorithms();
  }, [loadAlgorithms]);

  const clearResults = () => {
    setRun(null);
    setRunError(null);
    setComparison(null);
    setCompareError(null);
  };

  const handleProcessesChange = (next: ProcessInput[]) => {
    setProcesses(next);
    setValidation(EMPTY_VALIDATION);
    clearResults();
  };

  const handleAlgorithmChange = (next: SchedulingAlgorithm) => {
    setAlgorithm(next);
    clearResults();
  };

  const handleQuantumChange = (next: number) => {
    setQuantum(next);
    clearResults();
  };

  const precheck = (): { processes: ProcessInput[]; quantumError: string | null } | null => {
    const processResult = validateProcesses(processes);
    const quantumError = validateQuantum(quantum, algorithm);
    if (!processResult.valid || quantumError) {
      setValidation(processResult);
      setRunError(null);
      setCompareError(null);
      return null;
    }
    return {
      processes: processes.map((process) => ({ ...process, id: process.id.trim() })),
      quantumError: null,
    };
  };

  const handleRun = async () => {
    const checked = precheck();
    if (!checked) {
      return;
    }
    setRunning(true);
    setRun(null);
    setComparison(null);
    setRunError(null);
    setCompareError(null);
    try {
      const response = await api.runSchedule({
        algorithm,
        quantum,
        processes: checked.processes,
      });
      setRun(response);
      setValidation(EMPTY_VALIDATION);
      pushToast({
        tone: "success",
        title: "Schedule complete",
        description: `${ALGORITHM_LABELS[algorithm]} finished in ${formatMs(response.duration_ms)}.`,
      });
    } catch (error) {
      const apiError = getApiError(error);
      setRunError(apiError.message);
      pushToast({ tone: "error", title: "Schedule failed", description: apiError.message });
    } finally {
      setRunning(false);
    }
  };

  const handleCompare = async () => {
    const processResult = validateProcesses(processes);
    const quantumError = validateQuantum(quantum, "round_robin");
    if (!processResult.valid || quantumError) {
      setValidation(processResult);
      setCompareError(quantumError);
      return;
    }
    setComparing(true);
    setRun(null);
    setRunError(null);
    setComparison(null);
    setCompareError(null);
    try {
      const response = await api.compareSchedules({
        algorithms: SCHEDULING_ALGORITHMS,
        quantum,
        processes: processes.map((process) => ({ ...process, id: process.id.trim() })),
      });
      setComparison(response);
      setValidation(EMPTY_VALIDATION);
      pushToast({
        tone: "success",
        title: "Comparison complete",
        description: `${response.results.length} algorithms ran in ${formatMs(response.duration_ms)}.`,
      });
    } catch (error) {
      const apiError = getApiError(error);
      setCompareError(apiError.message);
      pushToast({ tone: "error", title: "Comparison failed", description: apiError.message });
    } finally {
      setComparing(false);
    }
  };

  const selectedInfo = algorithms.find((item) => item.id === algorithm);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CPU Scheduling Lab"
        title="CPU scheduling lab"
        description="Add a process workload, choose one of six scheduling algorithms, and inspect the Gantt chart, per-process timings and summary metrics produced by the C++ engine."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
        <ProcessEditor
          processes={processes}
          onChange={handleProcessesChange}
          errors={validation.rowErrors}
          disabled={busy}
          onLoadExample={() => {
            setProcesses(cloneExampleProcesses());
            setValidation(EMPTY_VALIDATION);
            clearResults();
          }}
        />

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Run configuration</CardTitle>
              <CardDescription>
                Choose an algorithm and execute it. Lower numeric priorities mean higher priority.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field
              label="Scheduling algorithm"
              htmlFor="scheduling-algorithm"
              tooltip="All six algorithms are implemented in the compiled C++ engine. Change the algorithm and run again to compare."
            >
              <select
                id="scheduling-algorithm"
                className={selectClassName}
                value={algorithm}
                onChange={(event) =>
                  handleAlgorithmChange(event.target.value as SchedulingAlgorithm)
                }
                disabled={busy}
              >
                {SCHEDULING_ALGORITHMS.map((id) => (
                  <option key={id} value={id}>
                    {ALGORITHM_LABELS[id]}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Round Robin quantum"
              htmlFor="rr-quantum"
              hint={
                algorithm === "round_robin"
                  ? "Each process runs for at most this many time units per turn."
                  : "Only Round Robin uses the quantum. It must still be a positive integer."
              }
              tooltip="New arrivals at a quantum boundary enter the ready queue before the expired process is requeued."
            >
              <input
                id="rr-quantum"
                type="number"
                min={1}
                step={1}
                className={inputClassName}
                value={Number.isFinite(quantum) ? quantum : ""}
                onChange={(event) =>
                  handleQuantumChange(
                    event.target.value === "" ? Number.NaN : Number(event.target.value),
                  )
                }
                disabled={busy}
              />
            </Field>

            {algorithmsError ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold">Algorithm notes could not be loaded.</p>
                    <p className="mt-0.5 break-words opacity-80">{algorithmsError}</p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => void loadAlgorithms()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {selectedInfo?.name ?? ALGORITHM_LABELS[algorithm]}
                  </span>
                  {selectedInfo ? (
                    <Badge tone={selectedInfo.preemptive ? "accent" : "neutral"}>
                      {selectedInfo.preemptive ? "Preemptive" : "Non-preemptive"}
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {selectedInfo?.description ??
                    "Algorithm details are loaded from the backend metadata endpoint."}
                </p>
                {selectedInfo ? (
                  <dl className="mt-3 space-y-1.5 text-[11px] leading-relaxed">
                    <div>
                      <dt className="inline font-semibold text-slate-700 dark:text-slate-300">
                        Complexity:{" "}
                      </dt>
                      <dd className="inline text-slate-500 dark:text-slate-400">
                        {selectedInfo.time_complexity}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold text-slate-700 dark:text-slate-300">
                        Tie-breaking:{" "}
                      </dt>
                      <dd className="inline text-slate-500 dark:text-slate-400">
                        {selectedInfo.tie_breaking}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>
            )}

            {validation.message ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {validation.message}
              </p>
            ) : null}

            <div className="flex flex-col gap-2">
              <Button onClick={() => void handleRun()} loading={running} disabled={busy} size="lg">
                {running ? null : <Play className="h-4 w-4" aria-hidden="true" />}
                Execute simulation
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleCompare()}
                loading={comparing}
                disabled={busy}
                size="lg"
              >
                {comparing ? null : <GitCompareArrows className="h-4 w-4" aria-hidden="true" />}
                Compare all algorithms
              </Button>
            </div>

            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" aria-hidden="true" />
              <span>
                Simulations are recorded in history and can be exported as JSON or CSV.
                <Tooltip
                  text="Execution time is measured around the C++ engine subprocess call, not invented or estimated."
                  label="About simulation timing"
                />
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {runError ? (
        <ErrorState
          title="The schedule could not be completed"
          message={runError}
          onRetry={() => void handleRun()}
        />
      ) : null}

      {compareError ? (
        <ErrorState
          title="The comparison could not be completed"
          message={compareError}
          onRetry={() => void handleCompare()}
        />
      ) : null}

      {run ? (
        <ScheduleResults
          result={run.result}
          simulationId={run.simulation_id}
          durationMs={run.duration_ms}
        />
      ) : comparison ? (
        <ComparisonPanel
          results={comparison.results}
          simulationId={comparison.simulation_id}
          durationMs={comparison.duration_ms}
        />
      ) : !runError && !compareError ? (
        <EmptyState
          icon={Cpu}
          title="No schedule results yet"
          description="Choose an algorithm and select “Execute simulation”. The Gantt chart, metrics and per-process timing table will appear here."
        />
      ) : null}
    </div>
  );
}
