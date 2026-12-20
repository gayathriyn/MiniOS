import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ComparisonPanel } from "@/components/scheduling/ComparisonPanel";
import { GanttChart } from "@/components/scheduling/GanttChart";
import { MemoryMap } from "@/components/memory/MemoryMap";
import { LifecycleDiagram } from "@/components/process/LifecycleDiagram";
import { ProcessDetailPanel } from "@/components/process/ProcessDetailPanel";
import { FrameGrid } from "@/components/virtualMemory/FrameGrid";
import type { ProcessDetail, ScheduleMetrics, ScheduleResult } from "@/types/api";

vi.mock("@/components/scheduling/ComparisonChart", () => ({
  ComparisonChart: () => <div data-testid="comparison-chart-mock" />,
}));

function metrics(overrides: Partial<ScheduleMetrics> = {}): ScheduleMetrics {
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

function scheduleResult(algorithm: string, overrides: Partial<ScheduleMetrics>): ScheduleResult {
  return { algorithm, quantum: 2, processes: [], gantt: [], metrics: metrics(overrides) };
}

function processDetail(overrides: Partial<ProcessDetail> = {}): ProcessDetail {
  return {
    id: "proc-1",
    name: "worker-1",
    state: "NEW",
    priority: 2,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    events: [
      {
        id: 1,
        action: "create",
        from_state: "",
        to_state: "NEW",
        timestamp: "2026-01-01T00:00:00Z",
        note: "Process created.",
      },
    ],
    ...overrides,
  };
}

describe("GanttChart", () => {
  it("renders busy and idle segments with a legend", () => {
    render(
      <GanttChart
        totalTime={10}
        gantt={[
          { process_id: "P1", start: 0, end: 4 },
          { process_id: null, start: 4, end: 6 },
          { process_id: "P2", start: 6, end: 10 },
        ]}
      />,
    );
    const segments = screen.getAllByTestId("gantt-segment");
    expect(segments).toHaveLength(3);
    expect(segments[0]).toHaveTextContent("P1");
    expect(segments[0]).toHaveTextContent("0–4");
    expect(segments[1]).toHaveTextContent("Idle");
    expect(segments[2]).toHaveTextContent("P2");
    expect(screen.getByText("Idle CPU")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Gantt chart with 3 execution segments" }),
    ).toBeInTheDocument();
  });

  it("shows an empty message when there are no segments", () => {
    render(<GanttChart gantt={[]} totalTime={0} />);
    expect(screen.getByText("No execution segments to display.")).toBeInTheDocument();
  });
});

describe("MemoryMap", () => {
  it("renders free and allocated blocks, legends and per-block fragmentation", () => {
    render(
      <MemoryMap
        totalSize={264}
        allocationUnit={8}
        blocks={[
          { start: 0, size: 120, process_id: "A", requested_size: 100 },
          { start: 120, size: 80, process_id: null, requested_size: 0 },
          { start: 200, size: 64, process_id: "B", requested_size: 60 },
        ]}
      />,
    );
    expect(screen.getAllByTestId("memory-block")).toHaveLength(3);
    expect(
      screen.getByRole("img", { name: "Memory map with 3 blocks over 264 bytes" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("A").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("B").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Allocation unit: 8 B")).toBeInTheDocument();
    expect(screen.getAllByText("Free").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("120").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("20").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("4").length).toBeGreaterThanOrEqual(1);
  });
});

describe("ComparisonPanel", () => {
  it("renders comparison rows, best-value badges and export links", () => {
    render(
      <ComparisonPanel
        simulationId="sim-12345678"
        durationMs={2.5}
        results={[
          scheduleResult("fcfs", {
            average_waiting_time: 5,
            average_turnaround_time: 10,
            average_response_time: 2,
            cpu_utilization: 0.8,
            throughput: 0.1,
            context_switches: 2,
          }),
          scheduleResult("sjf", {
            average_waiting_time: 3,
            average_turnaround_time: 12,
            average_response_time: 3,
            cpu_utilization: 0.9,
            throughput: 0.12,
            context_switches: 4,
          }),
        ]}
      />,
    );

    expect(screen.getByTestId("comparison-chart-mock")).toBeInTheDocument();
    expect(screen.getByText(/The best algorithm depends on the workload\./)).toBeInTheDocument();
    expect(screen.getByText("First Come First Served")).toBeInTheDocument();
    expect(screen.getByText("Shortest Job First")).toBeInTheDocument();
    expect(screen.getAllByText("Best")).toHaveLength(5);
    expect(screen.getByText(/engine time 2\.50 ms/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Export JSON/i })).toHaveAttribute(
      "href",
      "/api/simulations/sim-12345678/export?format=json",
    );
    expect(screen.getByRole("link", { name: /Export CSV/i })).toHaveAttribute(
      "href",
      "/api/simulations/sim-12345678/export?format=csv",
    );
  });
});

describe("Process lifecycle components", () => {
  it("highlights the active state in the lifecycle diagram", () => {
    const { container } = render(<LifecycleDiagram activeState="RUNNING" />);
    expect(
      container.querySelector('[data-testid="lifecycle-node-RUNNING"]'),
    ).toHaveAttribute("data-active", "true");
    expect(
      container.querySelector('[data-testid="lifecycle-node-READY"]'),
    ).toHaveAttribute("data-active", "false");
    expect(
      screen.getByTestId("lifecycle-diagram").getAttribute("aria-label"),
    ).toContain("currently RUNNING");
  });

  it("enables only valid actions and sends the selected action", () => {
    const onAction = vi.fn();
    const { rerender } = render(
      <ProcessDetailPanel
        detail={processDetail({ state: "NEW" })}
        submitting={null}
        actionError={null}
        onAction={onAction}
      />,
    );

    expect(screen.getByRole("button", { name: "Admit" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Dispatch" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Terminate" })).toBeDisabled();
    expect(screen.getByText(/Allowed from NEW:/)).toHaveTextContent("Admit");
    expect(screen.getByText("Process created.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Admit" }));
    expect(onAction).toHaveBeenCalledWith("admit");

    rerender(
      <ProcessDetailPanel
        detail={processDetail({ state: "READY" })}
        submitting={null}
        actionError="Transition rejected by the engine."
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("button", { name: "Dispatch" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Admit" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Transition rejected by the engine.");
  });

  it("disables every action for a terminated process", () => {
    render(
      <ProcessDetailPanel
        detail={processDetail({ state: "TERMINATED" })}
        submitting={null}
        actionError={null}
        onAction={() => undefined}
      />,
    );
    for (const name of ["Admit", "Dispatch", "Preempt", "Block", "Unblock", "Terminate"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByText(/no further actions/)).toBeInTheDocument();
  });
});

describe("FrameGrid", () => {
  it("renders page numbers, empty frames and highlights the changed frame by outcome", () => {
    render(
      <FrameGrid frames={[7, null, 1]} changedFrame={0} outcome="hit" />,
    );
    const cards = screen.getAllByTestId("frame-card");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent("Frame 0");
    expect(cards[0]).toHaveTextContent("7");
    expect(cards[0]).toHaveTextContent("page resident");
    expect(cards[0]).toHaveClass("ring-emerald-500");
    expect(cards[1]).toHaveTextContent("empty");
    expect(cards[1]).not.toHaveClass("ring-emerald-500");
    expect(cards[2]).toHaveTextContent("1");
  });

  it("uses a different highlight for a replaced page", () => {
    render(<FrameGrid frames={[0, 2]} changedFrame={1} outcome="replaced" />);
    const cards = screen.getAllByTestId("frame-card");
    expect(cards[1]).toHaveClass("ring-amber-500");
  });
});
