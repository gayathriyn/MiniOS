import { cn } from "@/lib/cn";
import { formatMemory, formatNumber } from "@/lib/format";
import type { MemoryBlock } from "@/types/api";

const ALLOCATED_PALETTE = [
  "bg-sky-600 text-white border-sky-700",
  "bg-violet-600 text-white border-violet-700",
  "bg-amber-400 text-amber-950 border-amber-500",
  "bg-rose-600 text-white border-rose-700",
  "bg-cyan-700 text-white border-cyan-800",
  "bg-fuchsia-700 text-white border-fuchsia-800",
  "bg-lime-700 text-white border-lime-800",
  "bg-orange-600 text-white border-orange-700",
  "bg-teal-700 text-white border-teal-800",
];

const FREE_CLASS =
  "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800";

export function MemoryMap({
  blocks,
  totalSize,
  allocationUnit,
}: {
  blocks: MemoryBlock[];
  totalSize: number;
  allocationUnit: number;
}) {
  if (blocks.length === 0 || totalSize <= 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
        No memory blocks to display.
      </p>
    );
  }

  const processIds = Array.from(
    new Set(
      blocks
        .map((block) => block.process_id)
        .filter((processId): processId is string => processId !== null),
    ),
  );
  const colorFor = new Map(
    processIds.map((processId, index) => [
      processId,
      ALLOCATED_PALETTE[index % ALLOCATED_PALETTE.length],
    ]),
  );

  return (
    <div data-testid="memory-map" className="space-y-4">
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[640px]">
          <div
            role="img"
            aria-label={`Memory map with ${blocks.length} blocks over ${totalSize} bytes`}
            className="flex h-20 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-inner dark:border-slate-700 dark:bg-slate-800/60"
          >
            {blocks.map((block) => {
              const widthPercent = (block.size / totalSize) * 100;
              const free = block.process_id === null;
              const range = `${block.start}–${block.start + block.size}`;
              const title = free
                ? `Free block: ${formatMemory(block.size)} at ${range}`
                : `Process ${block.process_id}: allocated ${formatMemory(block.size)} (requested ${formatMemory(
                    block.requested_size,
                  )}) at ${range}`;
              return (
                <div
                  key={`${block.start}-${block.size}-${block.process_id ?? "free"}`}
                  data-testid="memory-block"
                  title={title}
                  style={{ width: `${widthPercent}%` }}
                  className={cn(
                    "flex min-w-0 flex-col items-center justify-center overflow-hidden border-r px-1 text-[10px] font-semibold leading-tight last:border-r-0",
                    free ? FREE_CLASS : colorFor.get(block.process_id as string) ?? ALLOCATED_PALETTE[0],
                  )}
                >
                  {widthPercent >= 7 ? (
                    <>
                      <span className="max-w-full truncate">
                        {block.process_id ?? "Free"}
                      </span>
                      <span className="font-mono text-[9px] font-normal opacity-85">
                        {formatNumber(block.size, 0)} B
                      </span>
                      <span className="font-mono text-[9px] font-normal opacity-70">
                        {block.start}–{block.start + block.size}
                      </span>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-600 dark:text-slate-300">
        {processIds.map((processId) => (
          <span key={processId} className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-sm",
                (colorFor.get(processId) ?? ALLOCATED_PALETTE[0]).split(" ")[0],
              )}
              aria-hidden="true"
            />
            <span className="font-medium">{processId}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-300 dark:bg-emerald-700" aria-hidden="true" />
          <span className="font-medium">Free</span>
        </span>
        <span className="text-slate-400 dark:text-slate-500">
          Allocation unit: {formatMemory(allocationUnit)}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full min-w-[620px] border-collapse text-left text-xs">
          <caption className="sr-only">Memory block details</caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
              <th scope="col" className="px-3 py-2 font-semibold">Start</th>
              <th scope="col" className="px-3 py-2 font-semibold">End</th>
              <th scope="col" className="px-3 py-2 font-semibold">Owner</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Block size</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Requested</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Internal frag.</th>
            </tr>
          </thead>
          <tbody>
            {blocks.map((block) => (
              <tr
                key={`${block.start}-${block.size}-${block.process_id ?? "free"}`}
                className="border-b border-slate-100 last:border-0 dark:border-slate-800"
              >
                <td className="numeric px-3 py-2 text-slate-600 dark:text-slate-300">
                  {formatNumber(block.start, 0)}
                </td>
                <td className="numeric px-3 py-2 text-slate-600 dark:text-slate-300">
                  {formatNumber(block.start + block.size, 0)}
                </td>
                <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                  {block.process_id ?? "Free"}
                </td>
                <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                  {formatNumber(block.size, 0)}
                </td>
                <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                  {block.process_id === null ? "—" : formatNumber(block.requested_size, 0)}
                </td>
                <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                  {block.process_id === null
                    ? "—"
                    : formatNumber(block.size - block.requested_size, 0)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
