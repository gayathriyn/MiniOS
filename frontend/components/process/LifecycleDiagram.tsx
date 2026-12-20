import { PROCESS_STATES } from "@/lib/process";
import type { ProcessState } from "@/types/api";

const NODE_POSITIONS: Record<ProcessState, { x: number; y: number; width: number; label: string }> = {
  NEW: { x: 24, y: 52, width: 102, label: "NEW" },
  READY: { x: 200, y: 52, width: 106, label: "READY" },
  RUNNING: { x: 380, y: 52, width: 110, label: "RUNNING" },
  TERMINATED: { x: 596, y: 52, width: 136, label: "TERMINATED" },
  WAITING: { x: 380, y: 164, width: 110, label: "WAITING" },
};

const EDGES: Array<{ label: string; path: string; labelX: number; labelY: number; anchor?: "start" | "middle" | "end" }> = [
  { label: "admit", path: "M 126 74 L 196 74", labelX: 161, labelY: 66, anchor: "middle" },
  { label: "dispatch", path: "M 306 74 L 376 74", labelX: 341, labelY: 66, anchor: "middle" },
  { label: "terminate", path: "M 490 74 L 592 74", labelX: 541, labelY: 66, anchor: "middle" },
  {
    label: "preempt",
    path: "M 420 52 C 408 12, 300 12, 284 48",
    labelX: 352,
    labelY: 16,
    anchor: "middle",
  },
  { label: "block", path: "M 410 96 L 410 160", labelX: 402, labelY: 131, anchor: "end" },
  { label: "unblock", path: "M 460 160 L 460 100", labelX: 468, labelY: 133, anchor: "start" },
];

export function LifecycleDiagram({ activeState = null }: { activeState?: ProcessState | null }) {
  const description = `Process lifecycle state machine: ${PROCESS_STATES.join(
    ", ",
  )}. Valid transitions: NEW to READY (admit), READY to RUNNING (dispatch), RUNNING to READY (preempt), RUNNING to WAITING (block), WAITING to READY (unblock), and RUNNING to TERMINATED (terminate).${
    activeState ? ` The selected process is currently ${activeState}.` : ""
  }`;

  return (
    <figure className="space-y-2">
      <div className="overflow-x-auto pb-1">
        <svg
          viewBox="0 0 756 228"
          role="img"
          aria-label={description}
          data-testid="lifecycle-diagram"
          className="h-auto w-full min-w-[620px]"
        >
          <defs>
            <marker
              id="lifecycle-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
            </marker>
          </defs>

          {EDGES.map((edge) => (
            <g key={edge.label}>
              <path
                d={edge.path}
                fill="none"
                stroke="#64748b"
                strokeWidth={1.6}
                strokeLinecap="round"
                markerEnd="url(#lifecycle-arrow)"
              />
              <text
                x={edge.labelX}
                y={edge.labelY}
                textAnchor={edge.anchor ?? "middle"}
                className="fill-slate-500 text-[10.5px] font-semibold dark:fill-slate-400"
              >
                {edge.label}
              </text>
            </g>
          ))}

          {PROCESS_STATES.map((state) => {
            const node = NODE_POSITIONS[state];
            const active = state === activeState;
            return (
              <g key={state} data-testid={`lifecycle-node-${state}`} data-active={active ? "true" : "false"}>
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.width}
                  height={44}
                  rx={12}
                  strokeWidth={active ? 2.2 : 1.5}
                  className={
                    active
                      ? "fill-sky-100 stroke-sky-500 dark:fill-sky-950/80 dark:stroke-sky-400"
                      : "fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600"
                  }
                />
                <text
                  x={node.x + node.width / 2}
                  y={node.y + 27}
                  textAnchor="middle"
                  className={
                    active
                      ? "fill-sky-900 text-[12px] font-bold dark:fill-sky-100"
                      : "fill-slate-900 text-[12px] font-bold dark:fill-slate-100"
                  }
                >
                  {state}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        Transitions are enforced by the C++ engine. NEW → READY (admit), READY → RUNNING (dispatch),
        RUNNING → READY (preempt), RUNNING → WAITING (block), WAITING → READY (unblock), RUNNING →
        TERMINATED (terminate).
      </figcaption>
    </figure>
  );
}
