import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ExportButtons } from "@/components/ui/ExportButtons";
import { GanttChart } from "@/components/scheduling/GanttChart";
import { MetricsGrid } from "@/components/scheduling/MetricsGrid";
import { formatMs, formatNumber } from "@/lib/format";
import { ALGORITHM_LABELS } from "@/lib/scheduling";
import type { ScheduleResult, SchedulingAlgorithm } from "@/types/api";

export function ScheduleResults({
  result,
  simulationId,
  durationMs,
}: {
  result: ScheduleResult;
  simulationId: string;
  durationMs: number;
}) {
  const label =
    ALGORITHM_LABELS[result.algorithm as SchedulingAlgorithm] ?? result.algorithm;

  return (
    <section aria-label="Schedule results" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
              Schedule results
            </h2>
            <Badge tone="info">{label}</Badge>
            {result.algorithm === "round_robin" ? (
              <Badge tone="neutral">quantum {result.quantum}</Badge>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {result.processes.length} processes · engine time {formatMs(durationMs)} · simulation{" "}
            <span className="font-mono">{simulationId.slice(0, 8)}</span>
          </p>
        </div>
        <ExportButtons simulationId={simulationId} />
      </div>

      <MetricsGrid metrics={result.metrics} />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Gantt chart</CardTitle>
            <CardDescription>
              Execution order over the full simulation window. Grey segments are idle CPU periods.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <GanttChart gantt={result.gantt} totalTime={result.metrics.total_time} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Process results</CardTitle>
            <CardDescription>
              Per-process timing values from the C++ scheduler. Remaining time is shown after the
              simulation finishes.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <th scope="col" className="py-2 pr-3 font-semibold">Process</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Arrival</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Burst</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Priority</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Completion</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Waiting</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Turnaround</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Response</th>
                <th scope="col" className="py-2 text-right font-semibold">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {result.processes.map((process) => (
                <tr
                  key={process.id}
                  className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                >
                  <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                    {process.id}
                  </td>
                  <td className="numeric py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                    {formatNumber(process.arrival_time, 0)}
                  </td>
                  <td className="numeric py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                    {formatNumber(process.burst_time, 0)}
                  </td>
                  <td className="numeric py-2.5 pr-3 text-right text-slate-600 dark:text-slate-300">
                    {formatNumber(process.priority, 0)}
                  </td>
                  <td className="numeric py-2.5 pr-3 text-right font-medium text-slate-900 dark:text-slate-100">
                    {formatNumber(process.completion_time, 0)}
                  </td>
                  <td className="numeric py-2.5 pr-3 text-right text-sky-700 dark:text-sky-300">
                    {formatNumber(process.waiting_time, 0)}
                  </td>
                  <td className="numeric py-2.5 pr-3 text-right text-violet-700 dark:text-violet-300">
                    {formatNumber(process.turnaround_time, 0)}
                  </td>
                  <td className="numeric py-2.5 pr-3 text-right text-amber-700 dark:text-amber-300">
                    {formatNumber(process.response_time, 0)}
                  </td>
                  <td className="numeric py-2.5 text-right text-slate-500 dark:text-slate-400">
                    {formatNumber(process.remaining_time, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </section>
  );
}
