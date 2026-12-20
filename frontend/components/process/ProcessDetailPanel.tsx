import { History as HistoryIcon } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import {
  ACTION_LABELS,
  ALLOWED_ACTIONS,
  PROCESS_ACTIONS,
  STATE_DESCRIPTIONS,
  isActionAllowed,
  stateBadgeTone,
} from "@/lib/process";
import type { ProcessAction, ProcessDetail } from "@/types/api";

export function ProcessDetailPanel({
  detail,
  submitting,
  actionError,
  onAction,
}: {
  detail: ProcessDetail;
  submitting: ProcessAction | null;
  actionError: string | null;
  onAction: (action: ProcessAction) => void;
}) {
  const allowedActions = ALLOWED_ACTIONS[detail.state];
  const busy = submitting !== null;

  return (
    <Card data-testid="process-detail">
      <CardHeader>
        <div className="min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <span className="truncate">{detail.name}</span>
            <Badge tone={stateBadgeTone(detail.state)}>{detail.state}</Badge>
          </CardTitle>
          <CardDescription>
            <span className="font-mono text-[11px]">{detail.id}</span> · priority {detail.priority}
          </CardDescription>
        </div>
        <p className="max-w-xs text-right text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {STATE_DESCRIPTIONS[detail.state]}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            State transitions
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Only valid transitions are enabled. If an invalid operation reaches the backend, the C++
            engine rejects it with an error. MiniOS never starts, blocks or terminates real
            operating-system processes.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3" role="group" aria-label="Process actions">
            {PROCESS_ACTIONS.map((action) => {
              const allowed = isActionAllowed(detail.state, action);
              return (
                <Button
                  key={action}
                  variant={action === "terminate" ? "danger" : "outline"}
                  disabled={!allowed || busy}
                  loading={submitting === action}
                  title={
                    allowed
                      ? `Apply ${ACTION_LABELS[action]}`
                      : `${ACTION_LABELS[action]} is not allowed from ${detail.state}`
                  }
                  onClick={() => onAction(action)}
                >
                  {ACTION_LABELS[action]}
                </Button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            Allowed from {detail.state}:{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {allowedActions.length > 0
                ? allowedActions.map((action) => ACTION_LABELS[action]).join(", ")
                : "no further actions"}
            </span>
          </p>
          {actionError ? (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {actionError}
            </p>
          ) : null}
        </div>

        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Event history
            </h3>
            <Badge tone="neutral">
              {detail.events.length} event{detail.events.length === 1 ? "" : "s"}
            </Badge>
          </div>
          {detail.events.length === 0 ? (
            <EmptyState
              icon={HistoryIcon}
              title="No events recorded"
              description="State changes for this simulated process will appear here."
              className="mt-3 border-0 py-5"
            />
          ) : (
            <ol className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1" data-testid="process-events">
              {detail.events.map((event, index) => {
                const actionLabel =
                  event.action === "create"
                    ? "Create"
                    : (ACTION_LABELS[event.action as ProcessAction] ?? event.action);
                const tone =
                  event.action === "terminate"
                    ? "danger"
                    : event.action === "create"
                      ? "info"
                      : event.action === "block"
                        ? "warning"
                        : "neutral";
                return (
                  <li
                    key={event.id}
                    className={cn(
                      "rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/40",
                      index === detail.events.length - 1 && "border-sky-200 dark:border-sky-900",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="numeric text-[10px] text-slate-400 dark:text-slate-500">
                          #{index + 1}
                        </span>
                        <Badge tone={tone}>{actionLabel}</Badge>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {event.from_state
                            ? `${event.from_state} → ${event.to_state}`
                            : `→ ${event.to_state}`}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">
                        {formatDateTime(event.timestamp)}
                      </span>
                    </div>
                    {event.note ? (
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {event.note}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
