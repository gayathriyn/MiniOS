import { cn } from "@/lib/cn";

export type FrameOutcome = "hit" | "loaded" | "replaced" | null;

export function FrameGrid({
  frames,
  changedFrame,
  outcome,
}: {
  frames: Array<number | null>;
  changedFrame: number | null;
  outcome: FrameOutcome;
}) {
  return (
    <div
      data-testid="frame-grid"
      className="grid gap-3"
      style={{ gridTemplateColumns: "repeat(auto-fit, minmax(7rem, 1fr))" }}
    >
      {frames.map((page, index) => {
        const changed = changedFrame === index;
        const highlight =
          !changed || outcome === null
            ? ""
            : outcome === "hit"
              ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900"
              : outcome === "replaced"
                ? "ring-2 ring-amber-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900"
                : "ring-2 ring-sky-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900";
        return (
          <div
            key={index}
            data-testid="frame-card"
            data-frame-index={index}
            className={cn(
              "rounded-xl border px-3 py-3 text-center transition",
              page === null
                ? "border-dashed border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-500"
                : "border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-950/60 dark:text-white",
              highlight,
            )}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Frame {index}
            </p>
            <p
              className={cn(
                "numeric mt-1 text-2xl font-bold",
                page === null ? "text-slate-300 dark:text-slate-600" : "",
              )}
            >
              {page === null ? "—" : page}
            </p>
            <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
              {page === null ? "empty" : "page resident"}
            </p>
          </div>
        );
      })}
    </div>
  );
}
