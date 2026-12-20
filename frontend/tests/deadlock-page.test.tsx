import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DeadlockPage from "@/app/deadlock/page";
import { ToastProvider } from "@/hooks/useToast";
import type {
  BankersResponse,
  DeadlockDetectionResponse,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  detectDeadlock: vi.fn(),
  runBankers: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      detectDeadlock: mocks.detectDeadlock,
      runBankers: mocks.runBankers,
    },
  };
});

const DETECTION_RESPONSE: DeadlockDetectionResponse = {
  simulation_id: "sim-deadlock-12345678",
  created_at: "2026-01-01T00:00:00Z",
  duration_ms: 0.9,
  result: {
    deadlocked: true,
    deadlocked_processes: ["P0", "P1"],
    completed_sequence: ["P2"],
    work_trace: [
      {
        step: 1,
        process: "P2",
        work_before: [0, 0],
        work_after: [0, 0],
        request: [0, 0],
        allocation: [0, 0],
      },
    ],
    graph_edges: [
      { from: "A", to: "P0", type: "allocation", units: 1 },
      { from: "B", to: "P1", type: "allocation", units: 1 },
      { from: "P0", to: "B", type: "request", units: 1 },
      { from: "P1", to: "A", type: "request", units: 1 },
    ],
    cycles: [["P:P0", "R:B", "P:P1", "R:A", "P:P0"]],
    explanation:
      "Deadlock detected. These processes cannot finish with the current available resources and pending requests: P0, P1.",
  },
};

const BANKERS_RESPONSE: BankersResponse = {
  simulation_id: "sim-bankers-12345678",
  created_at: "2026-01-01T00:00:00Z",
  duration_ms: 1.1,
  result: {
    safe: true,
    safe_sequence: ["P1", "P3", "P0", "P2", "P4"],
    need: [
      [7, 4, 3],
      [1, 2, 2],
      [6, 0, 0],
      [0, 1, 1],
      [4, 3, 1],
    ],
    work_trace: [
      {
        step: 1,
        process: "P1",
        work_before: [3, 3, 2],
        work_after: [5, 3, 2],
        need: [1, 2, 2],
      },
    ],
    unfinished_processes: [],
    explanation:
      "Safe state. A completion order exists: P1 -> P3 -> P0 -> P2 -> P4. Each process can obtain its remaining need from currently available resources plus resources released by earlier processes.",
  },
};

function renderPage() {
  return render(
    <ToastProvider>
      <DeadlockPage />
    </ToastProvider>,
  );
}

describe("DeadlockPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.detectDeadlock.mockResolvedValue(DETECTION_RESPONSE);
    mocks.runBankers.mockResolvedValue(BANKERS_RESPONSE);
  });

  it("sends the detection example to the engine and renders the verdict, trace and graph", async () => {
    renderPage();
    expect(screen.getByTestId("allocation-0-0")).toHaveValue(1);
    expect(screen.getByTestId("request-0-1")).toHaveValue(1);
    expect(screen.getByTestId("available-0")).toHaveValue(0);
    expect(screen.getByText("No deadlock analysis yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Run detection/i }));
    expect(
      await screen.findByRole("heading", { name: "Deadlock detection result" }),
    ).toBeInTheDocument();
    expect(mocks.detectDeadlock).toHaveBeenCalledWith({
      processes: ["P0", "P1", "P2"],
      resources: ["A", "B"],
      allocation: [
        [1, 0],
        [0, 1],
        [0, 0],
      ],
      request: [
        [0, 1],
        [1, 0],
        [0, 0],
      ],
      available: [0, 0],
    });

    expect(screen.getAllByText("Deadlock detected").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("detection-trace")).toHaveTextContent("P2");
    expect(screen.getByTestId("resource-graph")).toBeInTheDocument();
    expect(screen.getByText("P0 → B → P1 → A → P0")).toBeInTheDocument();
    expect(screen.getAllByText("1 cycle").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("link", { name: /Export JSON/i })).toHaveAttribute(
      "href",
      "/api/simulations/sim-deadlock-12345678/export?format=json",
    );
  });

  it("clears a previous result when a matrix cell changes", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Run detection/i }));
    await screen.findByRole("heading", { name: "Deadlock detection result" });

    fireEvent.change(screen.getByTestId("allocation-0-0"), { target: { value: "2" } });
    expect(
      screen.queryByRole("heading", { name: "Deadlock detection result" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("No deadlock analysis yet")).toBeInTheDocument();
    expect(screen.getByTestId("allocation-0-0")).toHaveValue(2);
  });

  it("runs Banker's algorithm in its own mode and renders the safe sequence and Need matrix", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Banker's algorithm/i }));
    expect(screen.getByTestId("maximum-0-0")).toHaveValue(7);
    expect(screen.getByTestId("maximum-0-1")).toHaveValue(5);
    expect(screen.queryByTestId("request-0-0")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Run Banker's safety check/i }));
    expect(
      await screen.findByRole("heading", { name: /Banker's safety check result/i }),
    ).toBeInTheDocument();
    expect(mocks.runBankers).toHaveBeenCalledWith({
      processes: ["P0", "P1", "P2", "P3", "P4"],
      resources: ["A", "B", "C"],
      allocation: [
        [0, 1, 0],
        [2, 0, 0],
        [3, 0, 2],
        [2, 1, 1],
        [0, 0, 2],
      ],
      maximum: [
        [7, 5, 3],
        [3, 2, 2],
        [9, 0, 2],
        [2, 2, 2],
        [4, 3, 3],
      ],
      available: [3, 3, 2],
    });
    expect(mocks.detectDeadlock).not.toHaveBeenCalled();
    expect(screen.getAllByText("Safe state").length).toBeGreaterThanOrEqual(1);
    const sequence = screen.getByTestId("sequence-chips");
    for (const name of ["P1", "P3", "P0", "P2", "P4"]) {
      expect(within(sequence).getByText(name)).toBeInTheDocument();
    }
    const need = screen.getByTestId("need-matrix");
    expect(within(need).getByText("P0")).toBeInTheDocument();
    expect(within(need).getByText("7")).toBeInTheDocument();
    expect(within(need).getAllByText("4").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Unsafe is not the same as deadlocked/)).toBeInTheDocument();
    expect(screen.getByTestId("bankers-trace")).toHaveTextContent("[3, 3, 2]");
  });

  it("rejects Allocation greater than Maximum before calling the engine", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Banker's algorithm/i }));
    fireEvent.change(screen.getByTestId("allocation-0-0"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: /Run Banker's safety check/i }));

    expect(
      await screen.findByText("Allocation for P0 exceeds its Maximum for resource A."),
    ).toBeInTheDocument();
    expect(mocks.runBankers).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("heading", { name: /Banker's safety check result/i }),
    ).not.toBeInTheDocument();
  });

  it("applies renamed structure, preserves values, resizes matrices and rejects duplicates", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Process names"), {
      target: { value: "X, Y" },
    });
    fireEvent.change(screen.getByLabelText("Resource names"), {
      target: { value: "R1, R2, R3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply names" }));

    expect(screen.getByTestId("allocation-0-0")).toHaveValue(1);
    expect(screen.getByTestId("allocation-0-1")).toHaveValue(0);
    expect(screen.getByTestId("allocation-1-2")).toHaveValue(0);
    expect(screen.getByTestId("request-0-2")).toHaveValue(0);
    expect(screen.queryByTestId("allocation-2-0")).not.toBeInTheDocument();
    expect(screen.getByTestId("available-2")).toHaveValue(0);

    fireEvent.change(screen.getByTestId("allocation-1-2"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /Run detection/i }));
    await screen.findByRole("heading", { name: "Deadlock detection result" });
    expect(mocks.detectDeadlock).toHaveBeenCalledWith({
      processes: ["X", "Y"],
      resources: ["R1", "R2", "R3"],
      allocation: [
        [1, 0, 0],
        [0, 1, 4],
      ],
      request: [
        [0, 1, 0],
        [1, 0, 0],
      ],
      available: [0, 0, 0],
    });

    fireEvent.change(screen.getByLabelText("Process names"), {
      target: { value: "X, X" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply names" }));
    expect(
      await screen.findByText('process names must be unique. Duplicate: "X".'),
    ).toBeInTheDocument();
    expect(screen.getByTestId("allocation-1-2")).toHaveValue(4);
  });

  it("validates non-integer matrix values without calling the engine", async () => {
    renderPage();
    fireEvent.change(screen.getByTestId("allocation-0-0"), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: /Run detection/i }));
    expect(
      await screen.findByText(
        "Allocation values must be whole numbers between 0 and 1,000,000,000,000.",
      ),
    ).toBeInTheDocument();
    expect(mocks.detectDeadlock).not.toHaveBeenCalled();
  });

  it("shows an error when the engine rejects a run", async () => {
    mocks.detectDeadlock.mockRejectedValueOnce(new Error("Engine timed out."));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Run detection/i }));
    expect((await screen.findAllByText("Engine timed out.")).length).toBeGreaterThanOrEqual(1);
    await waitFor(() => expect(mocks.detectDeadlock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("heading", { name: "Deadlock detection result" })).not.toBeInTheDocument();
  });
});
