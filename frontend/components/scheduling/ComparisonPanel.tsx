import { Info, Star } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ExportButtons } from "@/components/ui/ExportButtons";
import { ComparisonChart } from "@/components/scheduling/ComparisonChart";
import { formatMs, formatNumber, formatPercent } from "@/lib/format";
import {
  ALGORITHM_LABELS,
  ALGORITHM_SHORT_LABELS,
  getBestMetrics,
} from "@/lib/scheduling";
import type { ScheduleResult, SchedulingAlgorithm } from "@/types/api";

function isBest(value: number, best: number): boolean {
  return Math.abs(value - best) < 1e-9;
}

function MetricValue({
  children,
  best,
}: {
  children: ReactNode;
  best: boolean;
}) {
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      {children}
      {best ? (
        <Badge tone="success" className="gap-0.5">
          <Star className="h-2.5 w-2.5" aria-hidden="true" />
          Best
        </Badge>
      ) : null}
    </span>
  );
}

export function ComparisonPanel({
  results,
  simulationId,
  durationMs,
}: {
  results: ScheduleResult[];
  simulationId?: string;
  durationMs?: number;
}) {
  const best = getBestMetrics(results);

  return (
    <section aria-label="Algorithm comparison results" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
            Algorithm comparison
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {results.length} algorithms ran on the identical workload
            {durationMs !== undefined ? ` · engine time ${formatMs(durationMs)}` : ""}
            {simulationId ? (
              <>
                {" "}· simulation <span className="font-mono">{simulationId.slice(0, 8)}</span>
              </>
            ) : null}
          </p>
        </div>
        {simulationId ? <ExportButtons simulationId={simulationId} /> : null}
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs leading-relaxed text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" />
        <p>
          <strong>The best algorithm depends on the workload.</strong> Compare waiting, turnaround,
          response, CPU utilization and context switches together. A scheduler that wins on average
          waiting time can lose on response time, fairness or context-switch cost. The “Best” badges
          mark only the best value for each metric on this input.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Average timing metrics</CardTitle>
            <CardDescription>
              Lower waiting, turnaround and response are better. The chart uses the real engine
              output from this run.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ComparisonChart results={results} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Metric table</CardTitle>
            <CardDescription>
              Full comparison of the scheduling metrics returned by the C++ engine.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <th scope="col" className="py-2 pr-4 font-semibold">Algorithm</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Avg waiting</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Avg turnaround</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Avg response</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">CPU utilization</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Throughput</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Context switches</th>
                <th scope="col" className="py-2 text-right font-semibold">Total time</th>
              </tr>
            </thead>
            <tbody>
              {results.map((result) => {
                const label =
                  ALGORITHM_LABELS[result.algorithm as SchedulingAlgorithm] ?? result.algorithm;
                return (
                  <tr
                    key={result.algorithm}
                    className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                  >
                    <th scope="row" className="py-3 pr-4 text-left align-top">
                      <span className="block font-semibold text-slate-900 dark:text-slate-100">
                        {label}
                      </span>
                      <span className="mt-0.5 block font-mono text-[10px] font-normal text-slate-400 dark:text-slate-500">
                        {ALGORITHM_SHORT_LABELS[result.algorithm] ?? result.algorithm}
                        {result.algorithm === "round_robin" ? ` · q=${result.quantum}` : ""}
                      </span>
                    </th>
                    <td className="numeric py-3 pr-4 text-right text-slate-700 dark:text-slate-200">
                      <MetricValue
                        best={isBest(result.metrics.average_waiting_time, best.waiting)}
                      >
                        {formatNumber(result.metrics.average_waiting_time)}
                      </MetricValue>
                    </td>
                    <td className="numeric py-3 pr-4 text-right text-slate-700 dark:text-slate-200">
                      <MetricValue
                        best={isBest(result.metrics.average_turnaround_time, best.turnaround)}
                      >
                        {formatNumber(result.metrics.average_turnaround_time)}
                      </MetricValue>
                    </td>
                    <td className="numeric py-3 pr-4 text-right text-slate-700 dark:text-slate-200">
                      <MetricValue
                        best={isBest(result.metrics.average_response_time, best.response)}
                      >
                        {formatNumber(result.metrics.average_response_time)}
                      </MetricValue>
                    </td>
                    <td className="numeric py-3 pr-4 text-right text-slate-700 dark:text-slate-200">
                      <MetricValue best={isBest(result.metrics.cpu_utilization, best.cpu)}>
                        {formatPercent(result.metrics.cpu_utilization)}
                      </MetricValue>
                    </td>
                    <td className="numeric py-3 pr-4 text-right text-slate-700 dark:text-slate-200">
                      <MetricValue best={isBest(result.metrics.throughput, best.throughput)}>
                        {formatNumber(result.metrics.throughput, 4)}
                      </MetricValue>
                    </td>
                    <td className="numeric py-3 pr-4 text-right text-slate-700 dark:text-slate-200">
                      {formatNumber(result.metrics.context_switches, 0)}
                    </td>
                    <td className="numeric py-3 text-right text-slate-700 dark:text-slate-200">
                      {formatNumber(result.metrics.total_time, 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Minimize waiting time
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Short-job-first variants often reduce average waiting, but a steady stream of short
            arrivals can starve long processes.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Minimize response time
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Preemption and a small Round Robin quantum put new processes on the CPU sooner, usually
            at the cost of more context switches.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Match the workload
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Burst-time distribution, arrival pattern, priority fairness and quantum size all change
            the ranking. Change the workload and run the comparison again.
          </p>
        </div>
      </div>
    </section>
  );
}
