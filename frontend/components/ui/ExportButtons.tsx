import { Download } from "lucide-react";

import { api } from "@/lib/api";
import { cn } from "@/lib/cn";

const linkClassName =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white dark:focus-visible:ring-offset-slate-950";

export function ExportButtons({
  simulationId,
  className,
}: {
  simulationId: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <a
        className={linkClassName}
        href={api.exportSimulationUrl(simulationId, "json")}
        download
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Export JSON
      </a>
      <a
        className={linkClassName}
        href={api.exportSimulationUrl(simulationId, "csv")}
        download
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Export CSV
      </a>
    </div>
  );
}
