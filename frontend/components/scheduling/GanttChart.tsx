import { cn } from "@/lib/cn";
import type { GanttSegment } from "@/types/api";

const PALETTE = [
  "bg-sky-600 text-white",
  "bg-violet-600 text-white",
  "bg-emerald-600 text-white",
  "bg-amber-400 text-amber-950",
  "bg-rose-600 text-white",
  "bg-cyan-700 text-white",
  "bg-fuchsia-700 text-white",
  "bg-lime-700 text-white",
  "bg-orange-600 text-white",
  "bg-teal-700 text-white",
];

const IDLE_CLASS = "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400";

export function GanttChart({
  gantt,
  totalTime,
}: {
  gantt: GanttSegment[];
  totalTime: number;
}) {
  if (gantt.length === 0 || totalTime <= 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
        No execution segments to display.
      </p>
    );
  }

  const processIds = Array.from(
    new Set(
      gantt
        .map((segment) => segment.process_id)
        .filter((processId): processId is string => processId !== null),
    ),
  );
  const colorFor = new Map(processIds.map((processId, index) => [processId, PALETTE[index % PALETTE.length]]));

  return (
    <div data-testid="gantt-chart">
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[640px]">
          <div
            role="img"
            aria-label={`Gantt chart with ${gantt.length} execution segments`}
            className="flex h-16 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-inner dark:border-slate-700 dark:bg-slate-800/60"
          >
            {gantt.map((segment, index) => {
              const duration = segment.end - segment.start;
              const widthPercent = (duration / totalTime) * 100;
              const idle = segment.process_id === null;
              const colorClass = idle
                ? IDLE_CLASS
                : colorFor.get(segment.process_id as string) ?? PALETTE[0];
              const label = segment.process_id ?? "Idle";
              return (
                <div
                  key={`${segment.start}-${segment.end}-${label}-${index}`}
                  data-testid="gantt-segment"
                  title={`${label}: ${segment.start} → ${segment.end} (${duration} time units)`}
                  style={{ width: `${widthPercent}%` }}
                  className={cn(
                    "flex min-w-0 flex-col items-center justify-center overflow-hidden border-r border-white/30 px-1 text-[10px] font-semibold leading-tight last:border-r-0 dark:border-slate-950/30",
                    colorClass,
                  )}
                >
                  {widthPercent >= 5 ? (
                    <>
                      <span className="max-w-full truncate">{label}</span>
                      <span className="font-mono text-[9px] font-normal opacity-80">
                        {segment.start}–{segment.end}
                      </span>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-600 dark:text-slate-300">
        {processIds.map((processId) => (
          <span key={processId} className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-sm",
                (colorFor.get(processId) ?? PALETTE[0]).split(" ")[0],
              )}
              aria-hidden="true"
            />
            <span className="font-medium">{processId}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
          <span className="font-medium">Idle CPU</span>
        </span>
      </div>
    </div>
  );
}
