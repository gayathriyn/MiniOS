import { Badge } from "@/components/ui/Badge";
import { truncate } from "@/lib/format";
import type { DeadlockGraphEdge } from "@/types/api";

function displayNode(node: string): string {
  return node.replace(/^[PR]:/, "");
}

export function ResourceGraph({
  processes,
  resources,
  edges,
  cycles,
}: {
  processes: string[];
  resources: string[];
  edges: DeadlockGraphEdge[];
  cycles: string[][];
}) {
  const drawable = processes.length <= 10 && resources.length <= 10;
  const rowHeight = 58;
  const rows = Math.max(processes.length, resources.length, 1);
  const height = Math.max(140, rows * rowHeight + 36);
  const startY = 42;
  const processY = new Map(processes.map((name, index) => [name, startY + index * rowHeight]));
  const resourceY = new Map(resources.map((name, index) => [name, startY + index * rowHeight]));

  return (
    <div className="space-y-4">
      {drawable ? (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2 dark:border-slate-800 dark:bg-slate-950/40">
            <svg
              viewBox={`0 0 760 ${height}`}
              role="img"
              aria-label={`Resource allocation graph with ${processes.length} processes, ${resources.length} resources and ${edges.length} edges`}
              data-testid="resource-graph"
              className="h-auto w-full min-w-[620px]"
              style={{ maxHeight: height * 1.25 }}
            >
              <defs>
                <marker
                  id="rag-allocation-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#0284c7" />
                </marker>
                <marker
                  id="rag-request-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#d97706" />
                </marker>
              </defs>

              {edges.map((edge, index) => {
                if (edge.type === "allocation") {
                  const y1 = resourceY.get(edge.from);
                  const y2 = processY.get(edge.to);
                  if (y1 === undefined || y2 === undefined) {
                    return null;
                  }
                  return (
                    <line
                      key={`alloc-${edge.from}-${edge.to}-${index}`}
                      x1={600}
                      y1={y1}
                      x2={162}
                      y2={y2}
                      stroke="#0284c7"
                      strokeWidth={1.6}
                      strokeOpacity={0.85}
                      markerEnd="url(#rag-allocation-arrow)"
                    >
                      <title>
                        {`${edge.from} → ${edge.to}: allocation of ${edge.units} unit(s)`}
                      </title>
                    </line>
                  );
                }
                const y1 = processY.get(edge.from);
                const y2 = resourceY.get(edge.to);
                if (y1 === undefined || y2 === undefined) {
                  return null;
                }
                return (
                  <line
                    key={`req-${edge.from}-${edge.to}-${index}`}
                    x1={160}
                    y1={y1}
                    x2={598}
                    y2={y2}
                    stroke="#d97706"
                    strokeWidth={1.6}
                    strokeOpacity={0.9}
                    strokeDasharray="5 4"
                    markerEnd="url(#rag-request-arrow)"
                  >
                    <title>{`${edge.from} → ${edge.to}: request for ${edge.units} unit(s)`}</title>
                  </line>
                );
              })}

              {processes.map((name, index) => {
                const y = startY + index * rowHeight;
                return (
                  <g key={`process-${name}`}>
                    <title>{`Process ${name}`}</title>
                    <rect
                      x={20}
                      y={y - 20}
                      width={140}
                      height={40}
                      rx={10}
                      strokeWidth={1.5}
                      className="fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600"
                    />
                    <text
                      x={90}
                      y={y + 4}
                      textAnchor="middle"
                      className="fill-slate-900 text-[11.5px] font-semibold dark:fill-slate-100"
                    >
                      {truncate(name, 16)}
                    </text>
                  </g>
                );
              })}

              {resources.map((name, index) => {
                const y = startY + index * rowHeight;
                return (
                  <g key={`resource-${name}`}>
                    <title>{`Resource ${name}`}</title>
                    <rect
                      x={600}
                      y={y - 20}
                      width={140}
                      height={40}
                      rx={10}
                      strokeWidth={1.5}
                      className="fill-sky-50 stroke-sky-300 dark:fill-sky-950/60 dark:stroke-sky-700"
                    />
                    <text
                      x={670}
                      y={y + 4}
                      textAnchor="middle"
                      className="fill-sky-950 text-[11.5px] font-semibold dark:fill-sky-100"
                    >
                      {truncate(name, 16)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-0.5 w-6 bg-sky-600" aria-hidden="true" />
              Allocation (resource → process)
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block h-0.5 w-6 border-t-2 border-dashed border-amber-600"
                aria-hidden="true"
              />
              Request (process → resource)
            </span>
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 px-3 py-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          The graph drawing is limited to 10 processes and 10 resources. Use the edge list below to
          inspect this larger problem.
        </p>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Cycles found in the graph
          </h3>
          <Badge tone={cycles.length > 0 ? "danger" : "success"}>
            {cycles.length} cycle{cycles.length === 1 ? "" : "s"}
          </Badge>
        </div>
        {cycles.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            No directed cycles were found in the resource-allocation graph.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {cycles.map((cycle, index) => (
              <li
                key={index}
                className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 font-mono text-[11px] text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
              >
                {cycle.map(displayNode).join(" → ")}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          A cycle in a single-instance resource graph proves deadlock. With multiple units per
          resource, a cycle can exist without a deadlock, so the work-based detection result is
          authoritative.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full min-w-[480px] border-collapse text-left text-xs">
          <caption className="sr-only">Resource-allocation graph edges</caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
              <th scope="col" className="px-3 py-2 font-semibold">Edge type</th>
              <th scope="col" className="px-3 py-2 font-semibold">From</th>
              <th scope="col" className="px-3 py-2 font-semibold">To</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Units</th>
            </tr>
          </thead>
          <tbody>
            {edges.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No allocation or request edges to display.
                </td>
              </tr>
            ) : (
              edges.map((edge, index) => (
                <tr
                  key={`${edge.type}-${edge.from}-${edge.to}-${index}`}
                  className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                >
                  <td className="px-3 py-2">
                    <Badge tone={edge.type === "allocation" ? "info" : "warning"}>
                      {edge.type === "allocation" ? "Allocation" : "Request"}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                    {edge.from}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                    {edge.to}
                  </td>
                  <td className="numeric px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                    {edge.units}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
