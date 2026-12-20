import { Compass } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        <Compass className="h-7 w-7" aria-hidden="true" />
      </span>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-600 dark:text-sky-400">
        404
      </p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
        This page does not exist
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
        The lab or report you requested is not part of MiniOS. Return to the dashboard to continue.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex h-10 items-center rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white transition hover:bg-sky-500"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
