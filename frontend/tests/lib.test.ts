import { beforeEach, describe, expect, it } from "vitest";

import { formatMs, formatNumber, formatPercent } from "@/lib/format";
import {
  ALLOWED_ACTIONS,
  ACTION_LABELS,
  PROCESS_ACTIONS,
  PROCESS_STATES,
  isActionAllowed,
} from "@/lib/process";
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  loadPreferences,
  resetPreferences,
  savePreferences,
} from "@/lib/preferences";
import {
  cloneExampleProcesses,
  createNewProcess,
  getBestMetrics,
  nextProcessId,
  validateProcesses,
  validateQuantum,
} from "@/lib/scheduling";
import { simulationKindLabel, simulationKindTone } from "@/lib/simulations";
import {
  EXAMPLE_REFERENCES,
  parseReferences,
  validateFrameCount,
} from "@/lib/virtualMemory";
import type { ProcessInput, ScheduleMetrics, ScheduleResult } from "@/types/api";

function metrics(overrides: Partial<ScheduleMetrics>): ScheduleMetrics {
  return {
    average_waiting_time: 5,
    average_turnaround_time: 10,
    average_response_time: 2,
    cpu_utilization: 0.8,
    throughput: 0.1,
    context_switches: 2,
    total_time: 20,
    busy_time: 16,
    idle_time: 4,
    ...overrides,
  };
}

function result(
  algorithm: string,
  overrides: Partial<ScheduleMetrics>,
): ScheduleResult {
  return {
    algorithm,
    quantum: 2,
    processes: [],
    gantt: [],
    metrics: metrics(overrides),
  };
}

describe("scheduling helpers", () => {
  it("returns a defensive copy of the example workload", () => {
    const first = cloneExampleProcesses();
    const second = cloneExampleProcesses();
    first[0].burst_time = 999;
    expect(second[0].burst_time).toBe(5);
    expect(first).not.toBe(second);
  });

  it("suggests the next free P-numbered process ID", () => {
    const existing: ProcessInput[] = [
      { id: "P1", arrival_time: 0, burst_time: 1, priority: 0 },
      { id: "P3", arrival_time: 0, burst_time: 1, priority: 0 },
      { id: "worker", arrival_time: 0, burst_time: 1, priority: 0 },
    ];
    expect(nextProcessId(existing)).toBe("P4");
    expect(nextProcessId([])).toBe("P1");
    const created = createNewProcess(existing);
    expect(created.id).toBe("P4");
    expect(created.burst_time).toBeGreaterThan(0);
  });

  it("accepts a valid workload and rejects duplicate IDs, empty workloads and bad numbers", () => {
    expect(validateProcesses(cloneExampleProcesses()).valid).toBe(true);

    expect(validateProcesses([])).toMatchObject({
      valid: false,
      message: "Add at least one process.",
    });

    const duplicate: ProcessInput[] = [
      { id: "P1", arrival_time: 0, burst_time: 2, priority: 0 },
      { id: " P1 ", arrival_time: 1, burst_time: 2, priority: 0 },
    ];
    const duplicateResult = validateProcesses(duplicate);
    expect(duplicateResult.valid).toBe(false);
    expect(duplicateResult.rowErrors[1]).toBe("Process ID must be unique.");
    expect(duplicateResult.message).toContain("Fix the highlighted");

    const rowError = (process: ProcessInput): string | undefined =>
      validateProcesses([process]).rowErrors[0];
    expect(rowError({ id: "", arrival_time: 0, burst_time: 2, priority: 0 })).toBe(
      "Process ID is required.",
    );
    expect(rowError({ id: "A", arrival_time: -1, burst_time: 2, priority: 0 })).toContain(
      "Arrival time must be an integer",
    );
    expect(rowError({ id: "A", arrival_time: 0, burst_time: 0, priority: 0 })).toContain(
      "Burst time must be an integer",
    );
    expect(rowError({ id: "A", arrival_time: 0, burst_time: 2, priority: 1.5 })).toContain(
      "Priority must be an integer",
    );
    expect(rowError({ id: "A", arrival_time: 0, burst_time: 2, priority: 1_000_000_001 })).toContain(
      "Priority must be between -1e9 and 1e9.",
    );
    expect(validateProcesses(cloneExampleProcesses()).valid).toBe(true);
  });

  it("validates that the quantum is always a positive integer", () => {
    expect(validateQuantum(2, "round_robin")).toBeNull();
    expect(validateQuantum(1, "fcfs")).toBeNull();
    expect(validateQuantum(0, "round_robin")).toBe(
      "Quantum must be an integer of 1 or more for Round Robin.",
    );
    expect(validateQuantum(0, "fcfs")).toBe("Quantum must be an integer of 1 or more.");
    expect(validateQuantum(1.5, "round_robin")).toContain("integer of 1 or more");
    expect(validateQuantum(1_000_000_001, "sjf")).toBe("Quantum is too large.");
  });

  it("finds the best real metric values across a comparison", () => {
    const best = getBestMetrics([
      result("fcfs", {
        average_waiting_time: 5,
        average_turnaround_time: 10,
        average_response_time: 2,
        cpu_utilization: 0.8,
        throughput: 0.1,
      }),
      result("sjf", {
        average_waiting_time: 3,
        average_turnaround_time: 12,
        average_response_time: 3,
        cpu_utilization: 0.9,
        throughput: 0.12,
      }),
    ]);
    expect(best).toEqual({
      waiting: 3,
      turnaround: 10,
      response: 2,
      cpu: 0.9,
      throughput: 0.12,
    });
  });
});

describe("virtual memory helpers", () => {
  it("parses comma, space and newline separated references", () => {
    expect(parseReferences("7, 0 1\n7,0").references).toEqual([7, 0, 1, 7, 0]);
    expect(parseReferences("7, 0 1\n7,0").error).toBeNull();
    expect(parseReferences(EXAMPLE_REFERENCES.join(" ")).references).toHaveLength(20);
  });

  it("reports clear errors for empty, negative, fractional and non-numeric references", () => {
    expect(parseReferences("  ").error).toBe("Enter at least one page number.");
    expect(parseReferences("7, -1").error).toContain('"-1" is not a non-negative integer');
    expect(parseReferences("7, 1.5").error).toContain('"1.5" is not a non-negative integer');
    expect(parseReferences("7, abc").error).toContain('"abc" is not a non-negative integer');
    expect(parseReferences("7,").references).toEqual([7]);
    expect(parseReferences(Array.from({ length: 10_001 }, () => "1").join(",")).error).toBe(
      "At most 10,000 page references are allowed.",
    );
  });

  it("validates the frame count range", () => {
    expect(validateFrameCount(1)).toBeNull();
    expect(validateFrameCount(1000)).toBeNull();
    expect(validateFrameCount(0)).toBe("Frame count must be an integer of 1 or more.");
    expect(validateFrameCount(2.5)).toBe("Frame count must be an integer of 1 or more.");
    expect(validateFrameCount(1001)).toBe("Frame count must be 1000 or fewer.");
  });
});

describe("process lifecycle helpers", () => {
  it("defines a transition table and rejects everything else", () => {
    expect(PROCESS_STATES).toEqual(["NEW", "READY", "RUNNING", "WAITING", "TERMINATED"]);
    expect(isActionAllowed("NEW", "admit")).toBe(true);
    expect(isActionAllowed("NEW", "dispatch")).toBe(false);
    expect(isActionAllowed("RUNNING", "preempt")).toBe(true);
    expect(isActionAllowed("RUNNING", "block")).toBe(true);
    expect(isActionAllowed("RUNNING", "terminate")).toBe(true);
    expect(isActionAllowed("READY", "terminate")).toBe(false);
    expect(isActionAllowed("WAITING", "unblock")).toBe(true);
    expect(ALLOWED_ACTIONS.TERMINATED).toEqual([]);
    expect(PROCESS_ACTIONS.every((action) => Boolean(ACTION_LABELS[action]))).toBe(true);
  });
});

describe("preferences persistence", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns defaults when nothing is stored", () => {
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("round-trips saved preferences", () => {
    const custom = {
      defaultQuantum: 4,
      defaultFrames: 5,
      defaultMemorySize: 2048,
      defaultAllocationUnit: 16,
    };
    savePreferences(custom);
    expect(window.localStorage.getItem(PREFERENCES_KEY)).toContain("2048");
    expect(loadPreferences()).toEqual(custom);
    resetPreferences();
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("recovers from corrupt JSON and sanitizes out-of-range values", () => {
    window.localStorage.setItem(PREFERENCES_KEY, "{not-json");
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);

    window.localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({
        defaultQuantum: 0,
        defaultFrames: 5000,
        defaultMemorySize: 64,
        defaultAllocationUnit: 128,
      }),
    );
    expect(loadPreferences()).toEqual({
      defaultQuantum: DEFAULT_PREFERENCES.defaultQuantum,
      defaultFrames: DEFAULT_PREFERENCES.defaultFrames,
      defaultMemorySize: 64,
      defaultAllocationUnit: 64,
    });
  });
});

describe("presentation helpers", () => {
  it("formats numbers, ratios and durations for engineers", () => {
    expect(formatNumber(10 / 3)).toBe("3.33");
    expect(formatNumber(Number.NaN)).toBe("—");
    expect(formatPercent(0.875)).toBe("87.5%");
    expect(formatMs(0.1234)).toBe("0.12 ms");
    expect(formatMs(12.34)).toBe("12.3 ms");
    expect(formatMs(1500)).toBe("1.50 s");
  });

  it("maps every simulation kind to a label and badge tone, including unknown kinds", () => {
    expect(simulationKindLabel("schedule_compare")).toBe("Algorithm comparison");
    expect(simulationKindLabel("custom_kind")).toBe("Custom kind");
    expect(simulationKindTone("deadlock_detect")).toBe("danger");
    expect(simulationKindTone("bankers")).toBe("success");
    expect(simulationKindTone("unknown")).toBe("neutral");
  });
});
