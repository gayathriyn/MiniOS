"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  PieChart,
  Play,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ExportButtons } from "@/components/ui/ExportButtons";
import { Field, inputClassName, selectClassName } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { VirtualMemoryExplorer } from "@/components/virtualMemory/VirtualMemoryExplorer";
import { usePreferences } from "@/hooks/usePreferences";
import { useToast } from "@/hooks/useToast";
import { api, getApiError } from "@/lib/api";
import { formatMs, formatNumber, formatPercent } from "@/lib/format";
import {
  EXAMPLE_REFERENCE_STRING,
  VIRTUAL_MEMORY_ALGORITHMS,
  VIRTUAL_MEMORY_LABELS,
  parseReferences,
  validateFrameCount,
} from "@/lib/virtualMemory";
import type {
  VirtualMemoryAlgorithm,
  VirtualMemoryAlgorithmInfo,
  VirtualMemoryRunResponse,
} from "@/types/api";

const FALLBACK_NOTES: Record<
  VirtualMemoryAlgorithm,
  { description: string; time_complexity: string; characteristics: string }
> = {
  fifo: {
    description:
      "First-In First-Out replaces the page that has been resident in memory for the longest time. It is simple and cheap, but it does not track recent usage.",
    time_complexity: "O(1) per reference with a queue",
    characteristics: "Suffers from Belady's anomaly: more frames can sometimes cause more faults.",
  },
  lru: {
    description:
      "Least Recently Used replaces the page whose most recent use was farthest in the past. It approximates optimal behaviour using only past references.",
    time_complexity: "O(1) per reference with a hash map and linked list",
    characteristics: "Tracks recency; never suffers from Belady's anomaly.",
  },
  optimal: {
    description:
      "Optimal (Belady's / MIN) replaces the page that will not be used for the longest time in the future. It is a theoretical benchmark that needs future knowledge.",
    time_complexity: "O(frames × references) in this simulation",
    characteristics: "Produces the minimum possible faults for a fixed frame count.",
  },
};

export default function VirtualMemoryPage() {
  const { preferences, loaded } = usePreferences();
  const { pushToast } = useToast();

  const [referencesInput, setReferencesInput] = useState(EXAMPLE_REFERENCE_STRING);
  const [parsed, setParsed] = useState(() => parseReferences(EXAMPLE_REFERENCE_STRING));
  const [frames, setFrames] = useState(3);
  const [algorithm, setAlgorithm] = useState<VirtualMemoryAlgorithm>("fifo");
  const [algorithmInfo, setAlgorithmInfo] = useState<VirtualMemoryAlgorithmInfo[]>([]);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(true);

  const [refsError, setRefsError] = useState<string | null>(null);
  const [framesError, setFramesError] = useState<string | null>(null);
  const [result, setResult] = useState<VirtualMemoryRunResponse | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (loaded) {
      setFrames(preferences.defaultFrames);
    }
  }, [loaded, preferences.defaultFrames]);

  const loadMetadata = useCallback(async () => {
    setMetadataLoading(true);
    setMetadataError(null);
    try {
      setAlgorithmInfo(await api.listVirtualMemoryAlgorithms());
    } catch (caught) {
      setMetadataError(getApiError(caught).message);
    } finally {
      setMetadataLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  const clearOutput = () => {
    setResult(null);
    setError(null);
    setFramesError(null);
  };

  const handleReferencesChange = (value: string) => {
    setReferencesInput(value);
    const next = parseReferences(value);
    setParsed(next);
    setRefsError(null);
    clearOutput();
  };

  const loadExample = () => {
    handleReferencesChange(EXAMPLE_REFERENCE_STRING);
    setRefsError(null);
  };

  const clearReferences = () => {
    handleReferencesChange("");
    setRefsError(null);
  };

  const handleRun = async () => {
    const nextParsed = parseReferences(referencesInput);
    const nextFramesError = validateFrameCount(frames);
    setParsed(nextParsed);
    setRefsError(nextParsed.error);
    setFramesError(nextFramesError);
    if (nextParsed.error || nextFramesError) {
      return;
    }

    setLoading(true);
    setResult(null);
    setError(null);
    try {
      const response = await api.runVirtualMemory({
        algorithm,
        frames,
        references: nextParsed.references,
      });
      setResult(response);
      setStep(1);
      pushToast({
        tone: "success",
        title: "Page replacement complete",
        description: `${VIRTUAL_MEMORY_LABELS[algorithm]}: ${response.result.hits} hits and ${
          response.result.faults
        } faults in ${formatMs(response.duration_ms)}.`,
      });
    } catch (caught) {
      const apiError = getApiError(caught);
      setError(apiError.message);
      pushToast({
        tone: "error",
        title: "Simulation failed",
        description: apiError.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const selectedInfo = algorithmInfo.find((item) => item.id === algorithm);
  const notes = selectedInfo ?? FALLBACK_NOTES[algorithm];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Virtual Memory Lab"
        title="Virtual memory lab"
        description="Enter a page reference string, choose a frame count and compare FIFO, LRU and Optimal page replacement step by step using the real C++ simulation."
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Simulation input</CardTitle>
            <CardDescription>
              Reference strings can use spaces, commas or new lines. Frame count controls how many
              pages can stay resident at once.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="space-y-4">
            <Field
              label="Reference string"
              htmlFor="reference-string"
              error={refsError}
              hint={
                parsed.error
                  ? undefined
                  : `${formatNumber(parsed.references.length, 0)} page reference(s) parsed.`
              }
              tooltip="Each number is a page identifier. Example: 7, 0, 1, 2, 0, 3, ... The full reference string is sent to the C++ engine."
            >
              <textarea
                id="reference-string"
                rows={5}
                spellCheck={false}
                className={`${inputClassName} h-auto min-h-[7.5rem] resize-y py-2 font-mono text-xs leading-relaxed`}
                value={referencesInput}
                onChange={(event) => handleReferencesChange(event.target.value)}
                disabled={loading}
                placeholder="7, 0, 1, 2, 0, 3"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={loadExample} disabled={loading}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Load example
              </Button>
              <Button variant="ghost" size="sm" onClick={clearReferences} disabled={loading}>
                Clear
              </Button>
            </div>
            <Field
              label="Frame count"
              htmlFor="frame-count"
              error={framesError}
              hint="Between 1 and 1000 frames."
              tooltip="The number of physical frames available to hold pages. More frames normally means fewer faults."
            >
              <input
                id="frame-count"
                type="number"
                min={1}
                max={1000}
                step={1}
                className={inputClassName}
                value={Number.isFinite(frames) ? frames : ""}
                onChange={(event) => {
                  setFrames(event.target.value === "" ? Number.NaN : Number(event.target.value));
                  clearOutput();
                }}
                disabled={loading}
              />
            </Field>
          </div>

          <div className="space-y-4">
            <Field
              label="Page replacement algorithm"
              htmlFor="vm-algorithm"
              tooltip="All three algorithms run in the compiled C++ engine. Choose any algorithm and run again with the same inputs to compare."
            >
              <select
                id="vm-algorithm"
                className={selectClassName}
                value={algorithm}
                onChange={(event) => {
                  setAlgorithm(event.target.value as VirtualMemoryAlgorithm);
                  clearOutput();
                }}
                disabled={loading}
              >
                {VIRTUAL_MEMORY_ALGORITHMS.map((id) => (
                  <option key={id} value={id}>
                    {VIRTUAL_MEMORY_LABELS[id]}
                    {id === "fifo"
                      ? " — First-In First-Out"
                      : id === "lru"
                        ? " — Least Recently Used"
                        : " — Belady's Optimal"}
                  </option>
                ))}
              </select>
            </Field>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {selectedInfo?.name ?? VIRTUAL_MEMORY_LABELS[algorithm]}
                </span>
                {selectedInfo ? <Badge tone="accent">{selectedInfo.time_complexity}</Badge> : null}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {notes.description}
              </p>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {notes.characteristics}
              </p>
              {metadataError ? (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="break-words">
                      Algorithm metadata could not be loaded: {metadataError}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => void loadMetadata()}
                      loading={metadataLoading}
                    >
                      {metadataLoading ? null : <RefreshCw className="h-3 w-3" aria-hidden="true" />}
                      Retry
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <Button
              size="lg"
              onClick={() => void handleRun()}
              loading={loading}
              disabled={loading}
              className="w-full"
            >
              {loading ? null : <Play className="h-4 w-4" aria-hidden="true" />}
              Run simulation
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="space-y-4" role="status" aria-label="Running page replacement simulation">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-80 w-full rounded-2xl" />
          <span className="sr-only">Running simulation…</span>
        </div>
      ) : error ? (
        <ErrorState
          title="The page replacement simulation could not be completed"
          message={error}
          onRetry={() => void handleRun()}
        />
      ) : result ? (
        <section aria-label="Virtual memory results" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                Simulation results
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>{VIRTUAL_MEMORY_LABELS[result.result.algorithm as VirtualMemoryAlgorithm] ?? result.result.algorithm}</span>
                <span aria-hidden="true">·</span>
                <span>{result.result.frames} frame(s)</span>
                <span aria-hidden="true">·</span>
                <span>{formatNumber(result.result.references.length, 0)} reference(s)</span>
                <span aria-hidden="true">·</span>
                <span>engine time {formatMs(result.duration_ms)}</span>
              </p>
            </div>
            <ExportButtons simulationId={result.simulation_id} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Page hits"
              value={formatNumber(result.result.hits, 0)}
              hint="References already resident in a frame"
              icon={CheckCircle2}
              tone="emerald"
              tooltip="A hit means the referenced page was already in one of the frames, so no replacement was needed."
            />
            <StatCard
              label="Page faults"
              value={formatNumber(result.result.faults, 0)}
              hint="References that required loading a page"
              icon={XCircle}
              tone="rose"
              tooltip="A fault means the page was not resident. The algorithm loads it into an empty frame or replaces a victim page."
            />
            <StatCard
              label="Hit ratio"
              value={formatPercent(result.result.hit_ratio)}
              hint="hits ÷ total references"
              icon={PieChart}
              tone="sky"
            />
            <StatCard
              label="Fault ratio"
              value={formatPercent(result.result.fault_ratio)}
              hint="faults ÷ total references"
              icon={Layers}
              tone="amber"
            />
          </div>

          <VirtualMemoryExplorer result={result.result} step={step} onStepChange={setStep} />
        </section>
      ) : (
        <EmptyState
          icon={Layers}
          title="No page replacement results yet"
          description="Choose an algorithm and select “Run simulation”. You can then step through every reference and watch pages enter, hit and leave the frames."
        />
      )}
    </div>
  );
}
