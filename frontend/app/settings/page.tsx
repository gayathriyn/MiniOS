"use client";

import {
  BookOpen,
  Database,
  ExternalLink,
  Info,
  Monitor,
  Moon,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Field, inputClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { usePreferences } from "@/hooks/usePreferences";
import { useTheme, type Theme } from "@/hooks/useTheme";
import { useToast } from "@/hooks/useToast";
import { API_BASE_URL, API_DOCS_URL } from "@/lib/api";
import { cn } from "@/lib/cn";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences";

const THEME_OPTIONS: Array<{
  id: Theme;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  { id: "light", label: "Light", description: "Bright interface for daylight.", icon: Sun },
  { id: "dark", label: "Dark", description: "Low-glare interface for dim rooms.", icon: Moon },
  {
    id: "system",
    label: "System",
    description: "Follow the operating-system preference.",
    icon: Monitor,
  },
];

function toNumber(raw: string): number {
  return raw === "" ? Number.NaN : Number(raw);
}

interface FormErrors {
  defaultQuantum: string | null;
  defaultFrames: string | null;
  defaultMemorySize: string | null;
  defaultAllocationUnit: string | null;
}

function validateForm(draft: Preferences): FormErrors {
  const errors: FormErrors = {
    defaultQuantum: null,
    defaultFrames: null,
    defaultMemorySize: null,
    defaultAllocationUnit: null,
  };
  if (
    !Number.isInteger(draft.defaultQuantum) ||
    draft.defaultQuantum < 1 ||
    draft.defaultQuantum > 1_000_000
  ) {
    errors.defaultQuantum = "Quantum must be an integer between 1 and 1,000,000.";
  }
  if (
    !Number.isInteger(draft.defaultFrames) ||
    draft.defaultFrames < 1 ||
    draft.defaultFrames > 1000
  ) {
    errors.defaultFrames = "Frame count must be an integer between 1 and 1000.";
  }
  if (
    !Number.isInteger(draft.defaultMemorySize) ||
    draft.defaultMemorySize < 1 ||
    draft.defaultMemorySize > 1_000_000_000
  ) {
    errors.defaultMemorySize = "Pool size must be an integer between 1 and 1,000,000,000 bytes.";
  }
  if (
    !Number.isInteger(draft.defaultAllocationUnit) ||
    draft.defaultAllocationUnit < 1 ||
    draft.defaultAllocationUnit > 1_000_000
  ) {
    errors.defaultAllocationUnit =
      "Allocation unit must be an integer between 1 and 1,000,000 bytes.";
  } else if (
    Number.isInteger(draft.defaultMemorySize) &&
    draft.defaultAllocationUnit > draft.defaultMemorySize
  ) {
    errors.defaultAllocationUnit = "Allocation unit must not exceed the default pool size.";
  }
  return errors;
}

export default function SettingsPage() {
  const { theme, resolvedTheme, setTheme, mounted } = useTheme();
  const { preferences, updatePreferences, reset, loaded } = usePreferences();
  const { pushToast } = useToast();

  const [draft, setDraft] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [initialized, setInitialized] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (loaded && !initialized) {
      setDraft(preferences);
      setInitialized(true);
    }
  }, [loaded, initialized, preferences]);

  const errors = validateForm(draft);
  const hasErrors = Object.values(errors).some(Boolean);

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    if (hasErrors) {
      pushToast({
        tone: "error",
        title: "Preferences not saved",
        description: "Fix the highlighted fields and try again.",
      });
      return;
    }
    updatePreferences(draft);
    setSubmitted(false);
    pushToast({
      tone: "success",
      title: "Preferences saved",
      description: "Lab defaults are stored in this browser and used by the labs.",
    });
  };

  const handleReset = () => {
    reset();
    setDraft(DEFAULT_PREFERENCES);
    setSubmitted(false);
    pushToast({
      tone: "info",
      title: "Lab defaults reset",
      description: "Quantum, frames, pool size and allocation unit are back to defaults. Theme choice is unchanged.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Settings"
        description="Choose the appearance and set the default values that pre-fill the scheduling, memory and virtual-memory labs. Preferences live in this browser only."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>
                  Pick a theme. “System” follows your operating-system colour scheme.
                </CardDescription>
              </div>
              <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
            </CardHeader>
            <CardContent className="space-y-3">
              <div
                role="group"
                aria-label="Theme"
                className="grid gap-3 sm:grid-cols-3"
              >
                {THEME_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const selected = mounted && theme === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTheme(option.id)}
                      className={cn(
                        "flex flex-col items-start gap-1.5 rounded-xl border px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
                        selected
                          ? "border-sky-300 bg-sky-50 text-sky-950 shadow-sm dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800/60",
                      )}
                    >
                      <span className="flex items-center gap-2 text-xs font-semibold">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        {option.label}
                      </span>
                      <span className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {option.description}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Current appearance:{" "}
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {mounted ? resolvedTheme : "…"}
                </span>{" "}
                · saved as{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                  minios-theme
                </code>{" "}
                in localStorage.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Lab defaults</CardTitle>
                <CardDescription>
                  These values pre-fill new forms in the labs. They do not change stored
                  simulations or existing memory pools.
                </CardDescription>
              </div>
              <SlidersHorizontal className="h-4 w-4 text-sky-500" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <form className="space-y-5" onSubmit={handleSave} noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Default Round Robin quantum"
                    htmlFor="default-quantum"
                    error={submitted ? errors.defaultQuantum : null}
                    hint="Pre-fills the quantum field in both scheduling labs."
                    tooltip="A positive integer used only by Round Robin. Smaller quanta improve response time but increase context switches."
                  >
                    <input
                      id="default-quantum"
                      type="number"
                      min={1}
                      max={1000000}
                      step={1}
                      className={inputClassName}
                      value={Number.isFinite(draft.defaultQuantum) ? draft.defaultQuantum : ""}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          defaultQuantum: toNumber(event.target.value),
                        }))
                      }
                    />
                  </Field>
                  <Field
                    label="Default virtual memory frames"
                    htmlFor="default-frames"
                    error={submitted ? errors.defaultFrames : null}
                    hint="Pre-fills the frame count in the Virtual Memory Lab."
                    tooltip="The number of frames available for page replacement. Between 1 and 1000."
                  >
                    <input
                      id="default-frames"
                      type="number"
                      min={1}
                      max={1000}
                      step={1}
                      className={inputClassName}
                      value={Number.isFinite(draft.defaultFrames) ? draft.defaultFrames : ""}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          defaultFrames: toNumber(event.target.value),
                        }))
                      }
                    />
                  </Field>
                  <Field
                    label="Default pool size (bytes)"
                    htmlFor="default-memory-size"
                    error={submitted ? errors.defaultMemorySize : null}
                    hint="Pre-fills new memory pool forms."
                    tooltip="The contiguous memory pool size used when you open the Memory Management Lab or start a new pool."
                  >
                    <input
                      id="default-memory-size"
                      type="number"
                      min={1}
                      max={1000000000}
                      step={1}
                      className={inputClassName}
                      value={Number.isFinite(draft.defaultMemorySize) ? draft.defaultMemorySize : ""}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          defaultMemorySize: toNumber(event.target.value),
                        }))
                      }
                    />
                  </Field>
                  <Field
                    label="Default allocation unit (bytes)"
                    htmlFor="default-allocation-unit"
                    error={submitted ? errors.defaultAllocationUnit : null}
                    hint="Requests round up to a multiple of this value."
                    tooltip="Internal fragmentation is the unused remainder after rounding each request up to the allocation unit. Must not exceed the default pool size."
                  >
                    <input
                      id="default-allocation-unit"
                      type="number"
                      min={1}
                      max={1000000}
                      step={1}
                      className={inputClassName}
                      value={
                        Number.isFinite(draft.defaultAllocationUnit)
                          ? draft.defaultAllocationUnit
                          : ""
                      }
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          defaultAllocationUnit: toNumber(event.target.value),
                        }))
                      }
                    />
                  </Field>
                </div>

                {submitted && hasErrors ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    Some defaults are invalid. Fix the highlighted fields before saving.
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit">
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save preferences
                  </Button>
                  <Button type="button" variant="outline" onClick={handleReset}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Reset lab defaults
                  </Button>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Saved defaults are applied the next time a lab page loads. Existing results and
                  open forms are not changed.
                </p>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Connections and documentation</CardTitle>
                <CardDescription>
                  Where this frontend expects to find the backend and API reference.
                </CardDescription>
              </div>
              <ExternalLink className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Frontend API base
                </p>
                <p className="mt-0.5 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {API_BASE_URL || "Same origin — /api/* is proxied by Next.js to the FastAPI backend"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                  href={API_DOCS_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open FastAPI Swagger docs
                </a>
                <Link
                  href="/docs"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Project documentation
                </Link>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                The Swagger URL is configured by{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                  NEXT_PUBLIC_API_DOCS_URL
                </code>{" "}
                and defaults to the local backend at port 8000.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Where data lives</CardTitle>
                <CardDescription>MiniOS keeps browser settings separate from simulation data.</CardDescription>
              </div>
              <Database className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" aria-hidden="true" />
                <p>
                  <strong className="text-slate-900 dark:text-slate-100">Browser preferences.</strong>{" "}
                  Theme and lab defaults are stored in localStorage under{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                    minios-preferences
                  </code>{" "}
                  and{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                    minios-theme
                  </code>
                  . They are not sent to the backend.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                <p>
                  <strong className="text-slate-900 dark:text-slate-100">Simulation data.</strong>{" "}
                  Simulations, memory pools and simulated processes are stored by the FastAPI backend
                  in its SQLite database and are shared by every browser that uses that backend.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
