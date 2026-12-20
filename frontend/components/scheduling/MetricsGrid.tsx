import {
  Activity,
  Clock3,
  Gauge,
  Hourglass,
  PauseCircle,
  Repeat2,
  Timer,
  Zap,
} from "lucide-react";

import { StatCard } from "@/components/ui/StatCard";
import { formatNumber, formatPercent } from "@/lib/format";
import type { ScheduleMetrics } from "@/types/api";

export function MetricsGrid({ metrics }: { metrics: ScheduleMetrics }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Avg waiting time"
        value={formatNumber(metrics.average_waiting_time)}
        hint="Time spent in the ready queue"
        icon={Clock3}
        tone="sky"
        tooltip="Average over all processes: completion time − arrival time − burst time."
      />
      <StatCard
        label="Avg turnaround time"
        value={formatNumber(metrics.average_turnaround_time)}
        hint="Arrival to completion"
        icon={Timer}
        tone="violet"
        tooltip="Average over all processes: completion time − arrival time."
      />
      <StatCard
        label="Avg response time"
        value={formatNumber(metrics.average_response_time)}
        hint="Arrival to first dispatch"
        icon={Zap}
        tone="amber"
        tooltip="Average over all processes: first time on the CPU − arrival time."
      />
      <StatCard
        label="CPU utilization"
        value={formatPercent(metrics.cpu_utilization)}
        hint={`${metrics.busy_time} busy / ${metrics.total_time} total`}
        icon={Activity}
        tone="emerald"
        tooltip="Busy CPU time divided by the simulation window from time 0 to the last completion."
      />
      <StatCard
        label="Throughput"
        value={formatNumber(metrics.throughput, 4)}
        hint="Completed processes per time unit"
        icon={Gauge}
        tone="sky"
        tooltip="Completed processes divided by the total simulation time."
      />
      <StatCard
        label="Context switches"
        value={formatNumber(metrics.context_switches, 0)}
        hint="Switches between different processes"
        icon={Repeat2}
        tone="rose"
        tooltip="Counts dispatches where the newly running process differs from the previous one. The initial dispatch and idle gaps are not counted."
      />
      <StatCard
        label="Total time"
        value={formatNumber(metrics.total_time, 0)}
        hint="Last completion time"
        icon={Hourglass}
        tone="slate"
        tooltip="Time from 0 to the completion of the last process."
      />
      <StatCard
        label="Idle time"
        value={formatNumber(metrics.idle_time, 0)}
        hint="CPU with no ready process"
        icon={PauseCircle}
        tone="slate"
        tooltip="Total time minus busy time. Idle periods are drawn as grey segments in the Gantt chart."
      />
    </div>
  );
}
