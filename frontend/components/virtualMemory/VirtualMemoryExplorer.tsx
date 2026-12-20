"use client";

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { FrameGrid, type FrameOutcome } from "@/components/virtualMemory/FrameGrid";
import { cn } from "@/lib/cn";
import { formatNumber, formatPercent } from "@/lib/format";
import type { VirtualMemoryResult, VirtualMemoryStep } from "@/types/api";

function framesLabel(frames: Array<number | null>): string {
  return frames.map((page) => (page === null ? "–" : String(page))).join(" | ");
}

export function VirtualMemoryExplorer({
  result,
  step,
  onStepChange,
}: {
  result: VirtualMemoryResult;
  step: number;
  onStepChange: (step: number) => void;
}) {
  const total = result.steps.length;
  const safeStep = Math.min(Math.max(step, 0), total);
  const current: VirtualMemoryStep | null = safeStep > 0 ? result.steps[safeStep - 1] : null;

  const emptyFrames: Array<number | null> = Array.from({ length: result.frames }, () => null);
  const framesAfter = current ? current.frames_after : emptyFrames;
  const outcome: FrameOutcome = current
    ? current.hit
      ? "hit"
      : current.replaced_page !== null
        ? "replaced"
        : "loaded"
    : null;

  let hitsSoFar = 0;
  let faultsSoFar = 0;
  for (let index = 0; index < safeStep; index += 1) {
    if (result.steps[index].hit) {
      hitsSoFar += 1;
    } else {
      faultsSoFar += 1;
    }
  }
  const executed = hitsSoFar + faultsSoFar;

  const listedSteps = result.steps.slice(0, 100);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Frame state explorer</CardTitle>
            <CardDescription>
              Step through each page reference. The frame grid shows the resident pages after the
              selected step; the highlighted frame is the one accessed by that step.
            </CardDescription>
          </div>
          <Badge tone="neutral">{formatNumber(total, 0)} reference(s)</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStepChange(0)}
              disabled={safeStep === 0}
            >
              <ChevronsLeft className="h-3.5 w-3.5" aria-hidden="true" />
              First
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStepChange(Math.max(0, safeStep - 1))}
              disabled={safeStep === 0}
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </Button>
            <span
              data-testid="step-indicator"
              className="numeric px-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Step {safeStep} of {total}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStepChange(Math.min(total, safeStep + 1))}
              disabled={safeStep >= total}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onStepChange(total)}
              disabled={safeStep >= total}
            >
              Last
              <ChevronsRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div>
            <label
              htmlFor="vm-step-range"
              className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Jump to step
            </label>
            <input
              id="vm-step-range"
              type="range"
              min={0}
              max={total}
              step={1}
              value={safeStep}
              onChange={(event) => onStepChange(Number(event.target.value))}
              className="h-2 w-full cursor-pointer accent-sky-600"
            />
          </div>

          <FrameGrid
            frames={framesAfter}
            changedFrame={current ? current.frame_index : null}
            outcome={outcome}
          />

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
            {current ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Reference #{current.step}: page {current.page}
                    </span>
                    <Badge tone={current.hit ? "success" : "danger"}>
                      {current.hit ? (
                        <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                      ) : (
                        <XCircle className="mr-1 h-3 w-3" aria-hidden="true" />
                      )}
                      {current.hit ? "Hit" : "Fault"}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {current.hit
                      ? `Page ${current.page} was already in frame ${current.frame_index}. No replacement was needed.`
                      : current.replaced_page !== null
                        ? `Page ${current.page} caused a fault and replaced page ${current.replaced_page} in frame ${current.frame_index}.`
                        : `Page ${current.page} caused a fault and was loaded into empty frame ${current.frame_index}.`}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Before: [{framesLabel(current.frames_before)}] → After: [
                    {framesLabel(current.frames_after)}]
                  </p>
                </div>
                <dl className="grid shrink-0 grid-cols-3 gap-3 text-center text-[11px]">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Hits so far</dt>
                    <dd className="numeric mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {hitsSoFar}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Faults so far</dt>
                    <dd className="numeric mt-0.5 text-base font-bold text-rose-600 dark:text-rose-400">
                      {faultsSoFar}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Hit ratio so far</dt>
                    <dd className="numeric mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                      {executed === 0 ? "—" : formatPercent(hitsSoFar / executed)}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Before the first reference every frame is empty. Select “Next” to execute step 1 and
                watch the frames change one reference at a time.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Step history</CardTitle>
            <CardDescription>
              Select a row to inspect that step. Frame contents are listed after each reference, in
              frame order.
            </CardDescription>
          </div>
          <Badge tone="neutral">
            {listedSteps.length < total
              ? `First ${listedSteps.length} of ${formatNumber(total, 0)} steps`
              : `${formatNumber(total, 0)} steps`}
          </Badge>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <div className="max-h-[28rem] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950">
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th scope="col" className="px-3 py-2 font-semibold">Step</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Page</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Result</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Replaced</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Frame index</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Frames after</th>
                </tr>
              </thead>
              <tbody>
                {listedSteps.map((item) => {
                  const selected = item.step === safeStep;
                  return (
                    <tr
                      key={item.step}
                      className={cn(
                        "border-b border-slate-100 last:border-0 dark:border-slate-800",
                        selected
                          ? "bg-sky-50 dark:bg-sky-950/40"
                          : "hover:bg-slate-50 dark:hover:bg-slate-900/50",
                      )}
                    >
                      <td className="px-3 py-1.5">
                        <button
                          type="button"
                          onClick={() => onStepChange(item.step)}
                          aria-pressed={selected}
                          className="rounded px-1 py-0.5 font-mono text-xs font-semibold text-sky-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-sky-300"
                        >
                          {item.step}
                        </button>
                      </td>
                      <td className="numeric px-3 py-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        {item.page}
                      </td>
                      <td className="px-3 py-1.5">
                        <Badge tone={item.hit ? "success" : "danger"}>
                          {item.hit ? "Hit" : "Fault"}
                        </Badge>
                      </td>
                      <td className="numeric px-3 py-1.5 text-slate-600 dark:text-slate-300">
                        {item.replaced_page === null ? "—" : item.replaced_page}
                      </td>
                      <td className="numeric px-3 py-1.5 text-slate-600 dark:text-slate-300">
                        {item.frame_index}
                      </td>
                      <td className="numeric px-3 py-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {framesLabel(item.frames_after)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {listedSteps.length < total ? (
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              The table lists the first {listedSteps.length} of {formatNumber(total, 0)} steps to
              keep rendering responsive. Use “Previous”, “Next” or the slider to inspect later steps.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
