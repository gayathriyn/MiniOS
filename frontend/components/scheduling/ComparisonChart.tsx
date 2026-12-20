"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatNumber } from "@/lib/format";
import { ALGORITHM_SHORT_LABELS } from "@/lib/scheduling";
import type { ScheduleResult } from "@/types/api";

interface ChartDatum {
  name: string;
  waiting: number;
  turnaround: number;
  response: number;
}

interface TooltipPayloadItem {
  name?: string | number;
  value?: number | string;
  color?: string;
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="mb-1.5 font-semibold text-slate-900 dark:text-white">{label}</p>
      <ul className="space-y-1">
        {payload.map((item) => (
          <li key={String(item.name)} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="h-2 w-2 rounded-sm"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {String(item.name)}
            </span>
            <span className="numeric font-semibold text-slate-900 dark:text-white">
              {formatNumber(Number(item.value), 2)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ComparisonChart({ results }: { results: ScheduleResult[] }) {
  const data: ChartDatum[] = results.map((result) => ({
    name: ALGORITHM_SHORT_LABELS[result.algorithm] ?? result.algorithm,
    waiting: result.metrics.average_waiting_time,
    turnaround: result.metrics.average_turnaround_time,
    response: result.metrics.average_response_time,
  }));
  const rotateLabels = data.length > 4;

  return (
    <div
      data-testid="comparison-chart"
      className="h-80 w-full text-slate-500 dark:text-slate-400"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }} barGap={4}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="currentColor"
            strokeOpacity={0.15}
            vertical={false}
          />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "currentColor" }}
            tickLine={false}
            axisLine={{ stroke: "currentColor", strokeOpacity: 0.2 }}
            interval={0}
            angle={rotateLabels ? -15 : 0}
            textAnchor={rotateLabels ? "end" : "middle"}
            height={rotateLabels ? 54 : 34}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "currentColor" }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => formatNumber(Number(value), 1)}
            width={44}
          />
          <Tooltip
            content={<ChartTooltip />}
            cursor={{ fill: "currentColor", fillOpacity: 0.05 }}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: "currentColor" }} />
          <Bar dataKey="waiting" name="Avg waiting" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={26} />
          <Bar dataKey="turnaround" name="Avg turnaround" fill="#8b5cf6" radius={[4, 4, 0, 0]} maxBarSize={26} />
          <Bar dataKey="response" name="Avg response" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
