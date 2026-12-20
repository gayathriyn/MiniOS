import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";

import { ResourceGraph } from "@/components/deadlock/ResourceGraph";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ExportButtons } from "@/components/ui/ExportButtons";
import { cn } from "@/lib/cn";
import { formatMs } from "@/lib/format";
import type { BankersResponse, DeadlockDetectionResponse } from "@/types/api";

function formatVector(values: number[]): string {
  return `[${values.join(", ")}]`;
}

function SequenceChips({
  items,
  emptyText,
}: {
  items: string[];
  emptyText: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-slate-500 dark:text-slate-400">{emptyText}</p>;
  }
  return (
    <ol className="flex flex-wrap items-center gap-1.5" data-testid="sequence-chips">
      {items.map((item, index) => (
        <li key={`${item}-${index}`} className="inline-flex items-center gap-1.5">
          <span className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 font-mono text-xs font-semibold text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100">
            {item}
          </span>
          {index < items.length - 1 ? (
            <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function VerdictBanner({
  positive,
  title,
  explanation,
}: {
  positive: boolean;
  title: string;
  explanation: string;
}) {
  const Icon = positive ? CheckCircle2 : AlertTriangle;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-2xl border p-4",
        positive
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
          : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100",
      )}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-bold">{title}</p>
        <p className="mt-1 text-xs leading-relaxed opacity-90">{explanation}</p>
      </div>
    </div>
  );
}

type Props =
  | {
      mode: "detect";
      response: DeadlockDetectionResponse;
      processes: string[];
      resources: string[];
    }
  | {
      mode: "bankers";
      response: BankersResponse;
      processes: string[];
      resources: string[];
    };

export function DeadlockResults({ mode, response, processes, resources }: Props) {
  if (mode === "detect") {
    const detection = (response as DeadlockDetectionResponse).result;
    const isDeadlocked = detection.deadlocked;
    return (
      <section aria-label="Deadlock detection results" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
              Deadlock detection result
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Work-based detection over {processes.length} process(es) and {resources.length}{" "}
              resource type(s) · engine time {formatMs(response.duration_ms)}
            </p>
          </div>
          <ExportButtons simulationId={response.simulation_id} />
        </div>

        <VerdictBanner
          positive={!isDeadlocked}
          title={isDeadlocked ? "Deadlock detected" : "No deadlock detected"}
          explanation={detection.explanation}
        />

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Deadlocked processes</CardTitle>
                <CardDescription>Processes that cannot finish with current work.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {detection.deadlocked_processes.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">None</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {detection.deadlocked_processes.map((name) => (
                    <Badge key={name} tone="danger">
                      {name}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Completed sequence</CardTitle>
                <CardDescription>Order in which processes could finish.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <SequenceChips
                items={detection.completed_sequence}
                emptyText="No process could finish with the available resources."
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Graph cycles</CardTitle>
                <CardDescription>Directed cycles found in the RAG.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <Badge tone={detection.cycles.length > 0 ? "danger" : "success"}>
                {detection.cycles.length} cycle{detection.cycles.length === 1 ? "" : "s"}
              </Badge>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Work trace</CardTitle>
              <CardDescription>
                Each step picks a process whose request fits in Work, then adds that process&apos;s
                allocation to Work.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {detection.work_trace.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No process could finish. Every unfinished process has a request larger than the
                current Work vector.
              </p>
            ) : (
              <table
                className="w-full min-w-[660px] border-collapse text-left text-xs"
                data-testid="detection-trace"
              >
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Step</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Process</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Work before</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Request</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Allocation</th>
                    <th scope="col" className="py-2 font-semibold">Work after</th>
                  </tr>
                </thead>
                <tbody>
                  {detection.work_trace.map((step) => (
                    <tr
                      key={step.step}
                      className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                    >
                      <td className="numeric py-2 pr-3 text-right text-slate-500 dark:text-slate-400">
                        {step.step}
                      </td>
                      <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                        {step.process}
                      </td>
                      <td className="numeric py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">
                        {formatVector(step.work_before)}
                      </td>
                      <td className="numeric py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">
                        {formatVector(step.request)}
                      </td>
                      <td className="numeric py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">
                        {formatVector(step.allocation)}
                      </td>
                      <td className="numeric py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {formatVector(step.work_after)}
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
              <CardTitle>Resource-allocation graph</CardTitle>
              <CardDescription>
                Requests (process → resource) and allocations (resource → process) from this input.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ResourceGraph
              processes={processes}
              resources={resources}
              edges={detection.graph_edges}
              cycles={detection.cycles}
            />
          </CardContent>
        </Card>
      </section>
    );
  }

  const bankers = (response as BankersResponse).result;
  const isSafe = bankers.safe;
  return (
    <section aria-label="Banker's algorithm results" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
            Banker&apos;s safety check result
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Safety check over {processes.length} process(es) and {resources.length} resource type(s)
            · engine time {formatMs(response.duration_ms)}
          </p>
        </div>
        <ExportButtons simulationId={response.simulation_id} />
      </div>

      <VerdictBanner
        positive={isSafe}
        title={isSafe ? "Safe state" : "Unsafe state"}
        explanation={bankers.explanation}
      />

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs leading-relaxed text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" />
        <p>
          <strong>Unsafe is not the same as deadlocked.</strong> A confirmed deadlock means processes
          are stuck now and cannot finish with the available resources and pending requests. An
          unsafe state means the system cannot guarantee that every process can obtain its maximum
          claim; a deadlock may still happen later, but it has not necessarily happened. Banker&apos;s
          algorithm avoids unsafe states; detection finds deadlocks that already exist.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Safe sequence</CardTitle>
              <CardDescription>
                One valid completion order found by the C++ engine, if one exists.
              </CardDescription>
            </div>
            <Badge tone={isSafe ? "success" : "danger"}>{isSafe ? "Safe" : "Unsafe"}</Badge>
          </CardHeader>
          <CardContent>
            <SequenceChips
              items={bankers.safe_sequence}
              emptyText="No process can start a safe sequence with the current available resources."
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Unfinished processes</CardTitle>
              <CardDescription>
                Processes that could not be added to the safe sequence.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {bankers.unfinished_processes.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                None — every process can finish in the safe sequence.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {bankers.unfinished_processes.map((name) => (
                  <Badge key={name} tone="danger">
                    {name}
                  </Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Need matrix</CardTitle>
              <CardDescription>Need = Maximum − Allocation, returned by the engine.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table
              className="w-full border-collapse text-left text-xs"
              data-testid="need-matrix"
            >
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th scope="col" className="py-2 pr-3 font-semibold">Process</th>
                  {resources.map((resource) => (
                    <th key={resource} scope="col" className="py-2 px-2 text-right font-semibold">
                      {resource}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {processes.map((process, rowIndex) => (
                  <tr
                    key={process}
                    className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                  >
                    <th
                      scope="row"
                      className="py-2 pr-3 text-left font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {process}
                    </th>
                    {resources.map((resource, colIndex) => (
                      <td
                        key={resource}
                        className="numeric py-2 px-2 text-right font-mono text-slate-700 dark:text-slate-300"
                      >
                        {bankers.need[rowIndex]?.[colIndex] ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Work trace</CardTitle>
              <CardDescription>
                Work starts at Available. When Need ≤ Work, the process finishes and its Allocation
                is added to Work.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {bankers.work_trace.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No process has Need ≤ Available, so no safe sequence can start.
              </p>
            ) : (
              <table
                className="w-full min-w-[600px] border-collapse text-left text-xs"
                data-testid="bankers-trace"
              >
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Step</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Process</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Work before</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Need</th>
                    <th scope="col" className="py-2 font-semibold">Work after</th>
                  </tr>
                </thead>
                <tbody>
                  {bankers.work_trace.map((step) => (
                    <tr
                      key={step.step}
                      className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                    >
                      <td className="numeric py-2 pr-3 text-right text-slate-500 dark:text-slate-400">
                        {step.step}
                      </td>
                      <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                        {step.process}
                      </td>
                      <td className="numeric py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">
                        {formatVector(step.work_before)}
                      </td>
                      <td className="numeric py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">
                        {formatVector(step.need)}
                      </td>
                      <td className="numeric py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {formatVector(step.work_after)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
