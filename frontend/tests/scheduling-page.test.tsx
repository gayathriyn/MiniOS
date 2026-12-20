import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SchedulingPage from "@/app/scheduling/page";
import { ToastProvider } from "@/hooks/useToast";
import { ApiError } from "@/lib/api";
import { ALGORITHM_LABELS, SCHEDULING_ALGORITHMS } from "@/lib/scheduling";
import type {
  AlgorithmInfo,
  ScheduleComparisonResponse,
  ScheduleResult,
  ScheduleRunResponse,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  listAlgorithms: vi.fn(),
  runSchedule: vi.fn(),
  compareSchedules: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listSchedulingAlgorithms: mocks.listAlgorithms,
      runSchedule: mocks.runSchedule,
      compareSchedules: mocks.compareSchedules,
    },
  };
});

const ALGORITHM_INFO: AlgorithmInfo[] = SCHEDULING_ALGORITHMS.map((id) => ({
  id,
  name: ALGORITHM_LABELS[id],
  preemptive: id === "round_robin" || id === "srtf" || id === "priority_preemptive",
  description: `Description for ${id}`,
  time_complexity: "O(n log n)",
  tie_breaking: "Input order",
}));

function scheduleResult(algorithm: string, waiting = 2.5): ScheduleResult {
  return {
    algorithm,
    quantum: 2,
    processes: [
      {
        id: "P1",
        arrival_time: 0,
        burst_time: 5,
        priority: 3,
        remaining_time: 0,
        completion_time: 5,
        waiting_time: waiting,
        turnaround_time: 5,
        response_time: 0,
      },
      {
        id: "P2",
        arrival_time: 1,
        burst_time: 3,
        priority: 1,
        remaining_time: 0,
        completion_time: 8,
        waiting_time: 4,
        turnaround_time: 7,
        response_time: 3,
      },
    ],
    gantt: [
      { process_id: "P1", start: 0, end: 5 },
      { process_id: "P2", start: 5, end: 8 },
    ],
    metrics: {
      average_waiting_time: waiting,
      average_turnaround_time: 6,
      average_response_time: 1.5,
      cpu_utilization: 1,
      throughput: 0.25,
      context_switches: 1,
      total_time: 8,
      busy_time: 8,
      idle_time: 0,
    },
  };
}

function runResponse(algorithm = "fcfs", waiting = 2.5, quantum = 2): ScheduleRunResponse {
  const response = scheduleResult(algorithm, waiting);
  response.quantum = quantum;
  return {
    simulation_id: "sim-sched-12345678",
    created_at: "2026-01-01T00:00:00Z",
    duration_ms: 1.25,
    result: response,
  };
}

function compareResponse(): ScheduleComparisonResponse {
  const fcfs = scheduleResult("fcfs", 4);
  fcfs.metrics = {
    ...fcfs.metrics,
    average_turnaround_time: 9,
    average_response_time: 2,
    cpu_utilization: 0.8,
    throughput: 0.1,
    context_switches: 2,
  };
  const sjf = scheduleResult("sjf", 2);
  sjf.metrics = {
    ...sjf.metrics,
    average_turnaround_time: 10,
    average_response_time: 3,
    cpu_utilization: 0.9,
    throughput: 0.2,
    context_switches: 3,
  };
  return {
    simulation_id: "sim-compare-12345678",
    created_at: "2026-01-01T00:00:00Z",
    duration_ms: 4.5,
    results: [fcfs, sjf],
  };
}

function renderPage() {
  return render(
    <ToastProvider>
      <SchedulingPage />
    </ToastProvider>,
  );
}

describe("SchedulingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.listAlgorithms.mockResolvedValue(ALGORITHM_INFO);
    mocks.runSchedule.mockResolvedValue(runResponse());
    mocks.compareSchedules.mockResolvedValue(compareResponse());
  });

  it("loads algorithm metadata from the backend and starts with an empty result state", async () => {
    renderPage();
    expect(await screen.findByText("Description for fcfs")).toBeInTheDocument();
    expect(mocks.listAlgorithms).toHaveBeenCalledTimes(1);
    expect(screen.getByText("No schedule results yet")).toBeInTheDocument();
    expect(screen.getByLabelText("Scheduling algorithm")).toHaveValue("fcfs");
    expect(screen.getByLabelText("Round Robin quantum")).toHaveValue(2);
    expect(screen.getAllByLabelText(/Process \d+ ID/)).toHaveLength(3);
  });

  it("blocks execution on invalid process input and shows row errors", async () => {
    renderPage();
    await screen.findByText("Description for fcfs");
    fireEvent.change(screen.getByLabelText("Process 1 burst time"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Execute simulation/i }));

    expect(
      await screen.findByText(/Row 1: Burst time must be an integer of 1 or more\./),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Fix the highlighted process fields before running the simulation."),
    ).toBeInTheDocument();
    expect(mocks.runSchedule).not.toHaveBeenCalled();
  });

  it("runs the selected algorithm and renders the returned schedule", async () => {
    renderPage();
    await screen.findByText("Description for fcfs");

    fireEvent.change(screen.getByLabelText("Process 1 ID"), { target: { value: "  CPU-A  " } });
    fireEvent.click(screen.getByRole("button", { name: /Execute simulation/i }));

    expect(await screen.findByRole("heading", { name: "Schedule results" })).toBeInTheDocument();
    expect(mocks.runSchedule).toHaveBeenCalledTimes(1);
    expect(mocks.runSchedule).toHaveBeenCalledWith({
      algorithm: "fcfs",
      quantum: 2,
      processes: [
        { id: "CPU-A", arrival_time: 0, burst_time: 5, priority: 3 },
        { id: "P2", arrival_time: 1, burst_time: 3, priority: 1 },
        { id: "P3", arrival_time: 2, burst_time: 8, priority: 2 },
      ],
    });
    expect(screen.getByTestId("gantt-chart")).toBeInTheDocument();
    expect(screen.getAllByTestId("gantt-segment")).toHaveLength(2);
    expect(screen.getAllByText("P2").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("link", { name: /Export JSON/i })).toHaveAttribute(
      "href",
      "/api/simulations/sim-sched-12345678/export?format=json",
    );
  });

  it("sends the Round Robin quantum and algorithm selection to the engine", async () => {
    mocks.runSchedule.mockResolvedValueOnce(runResponse("round_robin", 2.5, 3));
    renderPage();
    await screen.findByText("Description for fcfs");

    fireEvent.change(screen.getByLabelText("Scheduling algorithm"), {
      target: { value: "round_robin" },
    });
    fireEvent.change(screen.getByLabelText("Round Robin quantum"), { target: { value: "3" } });
    expect(await screen.findByText("Description for round_robin")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Execute simulation/i }));

    expect(await screen.findByRole("heading", { name: "Schedule results" })).toBeInTheDocument();
    expect(screen.getAllByText("Round Robin").length).toBeGreaterThanOrEqual(1);
    expect(mocks.runSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ algorithm: "round_robin", quantum: 3 }),
    );
    expect(screen.getByText("quantum 3")).toBeInTheDocument();
  });

  it("runs all six algorithms on identical input for comparison", async () => {
    renderPage();
    await screen.findByText("Description for fcfs");
    fireEvent.click(screen.getByRole("button", { name: /Compare all algorithms/i }));

    expect(
      await screen.findByRole("heading", { name: "Algorithm comparison" }),
    ).toBeInTheDocument();
    expect(mocks.compareSchedules).toHaveBeenCalledTimes(1);
    const payload = mocks.compareSchedules.mock.calls[0][0];
    expect(payload.algorithms).toEqual(SCHEDULING_ALGORITHMS);
    expect(payload.quantum).toBe(2);
    expect(payload.processes).toHaveLength(3);
    expect(screen.getAllByText("Best")).toHaveLength(5);
    expect(screen.getByText(/engine time 4\.50 ms/)).toBeInTheDocument();
  });

  it("shows an error state for engine failures and retries the same request", async () => {
    mocks.runSchedule
      .mockRejectedValueOnce(new ApiError(503, "engine_unavailable", "The C++ engine is unavailable."))
      .mockResolvedValueOnce(runResponse("fcfs", 1.5));
    renderPage();
    await screen.findByText("Description for fcfs");

    fireEvent.click(screen.getByRole("button", { name: /Execute simulation/i }));
    expect(
      await screen.findByText("The schedule could not be completed"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("The C++ engine is unavailable.").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("heading", { name: "Schedule results" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Try again/i }));
    expect(await screen.findByRole("heading", { name: "Schedule results" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.runSchedule).toHaveBeenCalledTimes(2));
  });

  it("clears stale results when the workload or algorithm changes", async () => {
    renderPage();
    await screen.findByText("Description for fcfs");
    fireEvent.click(screen.getByRole("button", { name: /Execute simulation/i }));
    await screen.findByRole("heading", { name: "Schedule results" });

    fireEvent.change(screen.getByLabelText("Scheduling algorithm"), {
      target: { value: "sjf" },
    });
    expect(screen.queryByRole("heading", { name: "Schedule results" })).not.toBeInTheDocument();
    expect(screen.getByText("No schedule results yet")).toBeInTheDocument();
    expect(screen.getByText("Description for sjf")).toBeInTheDocument();
  });
});
