import type {
  ProcessInput,
  ScheduleMetrics,
  ScheduleResult,
  SchedulingAlgorithm,
} from "@/types/api";

export const SCHEDULING_ALGORITHMS: SchedulingAlgorithm[] = [
  "fcfs",
  "sjf",
  "srtf",
  "round_robin",
  "priority_non_preemptive",
  "priority_preemptive",
];

export const ALGORITHM_LABELS: Record<SchedulingAlgorithm, string> = {
  fcfs: "First Come First Served",
  sjf: "Shortest Job First",
  srtf: "Shortest Remaining Time First",
  round_robin: "Round Robin",
  priority_non_preemptive: "Priority (non-preemptive)",
  priority_preemptive: "Priority (preemptive)",
};

export const ALGORITHM_SHORT_LABELS: Record<string, string> = {
  fcfs: "FCFS",
  sjf: "SJF",
  srtf: "SRTF",
  round_robin: "Round Robin",
  priority_non_preemptive: "Priority NP",
  priority_preemptive: "Priority P",
};

export const EXAMPLE_PROCESSES: ProcessInput[] = [
  { id: "P1", arrival_time: 0, burst_time: 5, priority: 3 },
  { id: "P2", arrival_time: 1, burst_time: 3, priority: 1 },
  { id: "P3", arrival_time: 2, burst_time: 8, priority: 2 },
];

export function cloneExampleProcesses(): ProcessInput[] {
  return EXAMPLE_PROCESSES.map((process) => ({ ...process }));
}

export function nextProcessId(processes: ProcessInput[]): string {
  const taken = new Set(processes.map((process) => process.id.trim()));
  let highest = 0;
  for (const id of taken) {
    const match = /^P(\d+)$/.exec(id);
    if (match) {
      highest = Math.max(highest, Number(match[1]));
    }
  }
  let candidate = highest + 1;
  while (taken.has(`P${candidate}`)) {
    candidate += 1;
  }
  return `P${candidate}`;
}

export function createNewProcess(processes: ProcessInput[]): ProcessInput {
  return {
    id: nextProcessId(processes),
    arrival_time: 0,
    burst_time: 4,
    priority: 0,
  };
}

export interface ProcessValidationResult {
  valid: boolean;
  rowErrors: Record<number, string>;
  message: string | null;
}

export function validateProcesses(processes: ProcessInput[]): ProcessValidationResult {
  const rowErrors: Record<number, string> = {};
  if (processes.length === 0) {
    return { valid: false, rowErrors, message: "Add at least one process." };
  }
  if (processes.length > 1000) {
    return { valid: false, rowErrors, message: "At most 1000 processes are allowed." };
  }

  const seen = new Set<string>();
  processes.forEach((process, index) => {
    const id = process.id.trim();
    if (!id) {
      rowErrors[index] = "Process ID is required.";
    } else if (id.length > 64) {
      rowErrors[index] = "Process ID must be 64 characters or fewer.";
    } else if (seen.has(id)) {
      rowErrors[index] = "Process ID must be unique.";
    } else {
      seen.add(id);
    }

    if (!Number.isInteger(process.arrival_time) || process.arrival_time < 0) {
      rowErrors[index] =
        rowErrors[index] ?? "Arrival time must be an integer of 0 or more.";
    } else if (process.arrival_time > 1_000_000_000_000) {
      rowErrors[index] = rowErrors[index] ?? "Arrival time is too large.";
    }

    if (!Number.isInteger(process.burst_time) || process.burst_time < 1) {
      rowErrors[index] =
        rowErrors[index] ?? "Burst time must be an integer of 1 or more.";
    } else if (process.burst_time > 1_000_000_000) {
      rowErrors[index] = rowErrors[index] ?? "Burst time is too large.";
    }

    if (!Number.isInteger(process.priority)) {
      rowErrors[index] = rowErrors[index] ?? "Priority must be an integer.";
    } else if (Math.abs(process.priority) > 1_000_000_000) {
      rowErrors[index] = rowErrors[index] ?? "Priority must be between -1e9 and 1e9.";
    }
  });

  const valid = Object.keys(rowErrors).length === 0;
  return {
    valid,
    rowErrors,
    message: valid ? null : "Fix the highlighted process fields before running the simulation.",
  };
}

export function validateQuantum(
  quantum: number,
  algorithm: SchedulingAlgorithm,
): string | null {
  if (!Number.isInteger(quantum) || quantum < 1) {
    return algorithm === "round_robin"
      ? "Quantum must be an integer of 1 or more for Round Robin."
      : "Quantum must be an integer of 1 or more.";
  }
  if (quantum > 1_000_000_000) {
    return "Quantum is too large.";
  }
  return null;
}

export interface BestMetrics {
  waiting: number;
  turnaround: number;
  response: number;
  throughput: number;
  cpu: number;
}

export function getBestMetrics(results: ScheduleResult[]): BestMetrics {
  const values = (pick: (metrics: ScheduleMetrics) => number) =>
    results.map((result) => pick(result.metrics));
  return {
    waiting: Math.min(...values((metrics) => metrics.average_waiting_time)),
    turnaround: Math.min(...values((metrics) => metrics.average_turnaround_time)),
    response: Math.min(...values((metrics) => metrics.average_response_time)),
    throughput: Math.max(...values((metrics) => metrics.throughput)),
    cpu: Math.max(...values((metrics) => metrics.cpu_utilization)),
  };
}
