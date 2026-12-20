import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import VirtualMemoryPage from "@/app/virtual-memory/page";
import { ToastProvider } from "@/hooks/useToast";
import { ApiError } from "@/lib/api";
import { EXAMPLE_REFERENCES } from "@/lib/virtualMemory";
import type {
  VirtualMemoryAlgorithmInfo,
  VirtualMemoryResult,
  VirtualMemoryRunResponse,
  VirtualMemoryStep,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  listAlgorithms: vi.fn(),
  runVirtualMemory: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listVirtualMemoryAlgorithms: mocks.listAlgorithms,
      runVirtualMemory: mocks.runVirtualMemory,
    },
  };
});

const METADATA: VirtualMemoryAlgorithmInfo[] = [
  {
    id: "fifo",
    name: "FIFO",
    description: "FIFO evicts the page loaded first.",
    time_complexity: "O(r × f)",
    characteristics: "Can show Belady's anomaly.",
  },
  {
    id: "lru",
    name: "LRU",
    description: "LRU evicts the least recently used page.",
    time_complexity: "O(r × f)",
    characteristics: "Tracks recency.",
  },
  {
    id: "optimal",
    name: "Optimal (Belady's)",
    description: "Optimal evicts the page used farthest in the future.",
    time_complexity: "O(r² × f)",
    characteristics: "Needs future knowledge.",
  },
];

const STEPS: VirtualMemoryStep[] = [
  {
    step: 1,
    page: 7,
    hit: false,
    fault: true,
    replaced_page: null,
    frame_index: 0,
    frames_before: [null, null, null],
    frames_after: [7, null, null],
  },
  {
    step: 2,
    page: 0,
    hit: false,
    fault: true,
    replaced_page: null,
    frame_index: 1,
    frames_before: [7, null, null],
    frames_after: [7, 0, null],
  },
  {
    step: 3,
    page: 7,
    hit: true,
    fault: false,
    replaced_page: null,
    frame_index: 0,
    frames_before: [7, 0, null],
    frames_after: [7, 0, null],
  },
  {
    step: 4,
    page: 1,
    hit: false,
    fault: true,
    replaced_page: null,
    frame_index: 2,
    frames_before: [7, 0, null],
    frames_after: [7, 0, 1],
  },
  {
    step: 5,
    page: 0,
    hit: true,
    fault: false,
    replaced_page: null,
    frame_index: 1,
    frames_before: [7, 0, 1],
    frames_after: [7, 0, 1],
  },
];

const RESULT: VirtualMemoryResult = {
  algorithm: "fifo",
  frames: 3,
  references: [7, 0, 7, 1, 0],
  steps: STEPS,
  hits: 2,
  faults: 3,
  hit_ratio: 0.4,
  fault_ratio: 0.6,
};

function runResponse(overrides: Partial<VirtualMemoryResult> = {}): VirtualMemoryRunResponse {
  return {
    simulation_id: "sim-vm-12345678",
    created_at: "2026-01-01T00:00:00Z",
    duration_ms: 0.8,
    result: { ...RESULT, ...overrides },
  };
}

function renderPage() {
  return render(
    <ToastProvider>
      <VirtualMemoryPage />
    </ToastProvider>,
  );
}

describe("VirtualMemoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.listAlgorithms.mockResolvedValue(METADATA);
    mocks.runVirtualMemory.mockResolvedValue(runResponse());
  });

  it("loads algorithm metadata, pre-fills the example and shows an empty result state", async () => {
    renderPage();
    expect(await screen.findByText("FIFO evicts the page loaded first.")).toBeInTheDocument();
    expect(mocks.listAlgorithms).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Reference string")).toHaveValue(EXAMPLE_REFERENCES.join(", "));
    expect(screen.getByText("20 page reference(s) parsed.")).toBeInTheDocument();
    expect(screen.getByLabelText("Frame count")).toHaveValue(3);
    expect(screen.getByText("No page replacement results yet")).toBeInTheDocument();
  });

  it("validates the reference string and frame count before calling the engine", async () => {
    renderPage();
    await screen.findByText("FIFO evicts the page loaded first.");

    fireEvent.change(screen.getByLabelText("Reference string"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: /Run simulation/i }));
    expect(await screen.findByText("Enter at least one page number.")).toBeInTheDocument();
    expect(mocks.runVirtualMemory).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Reference string"), {
      target: { value: "7, 0, -3" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Run simulation/i }));
    expect(
      await screen.findByText('"-3" is not a non-negative integer page number.'),
    ).toBeInTheDocument();
    expect(mocks.runVirtualMemory).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Reference string"), { target: { value: "7, 0" } });
    fireEvent.change(screen.getByLabelText("Frame count"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: /Run simulation/i }));
    expect(
      await screen.findByText("Frame count must be an integer of 1 or more."),
    ).toBeInTheDocument();
    expect(mocks.runVirtualMemory).not.toHaveBeenCalled();
  });

  it("renders the real run result and steps through the frames", async () => {
    renderPage();
    await screen.findByText("FIFO evicts the page loaded first.");
    fireEvent.click(screen.getByRole("button", { name: /Run simulation/i }));

    expect(await screen.findByRole("heading", { name: "Simulation results" })).toBeInTheDocument();
    expect(mocks.runVirtualMemory).toHaveBeenCalledWith({
      algorithm: "fifo",
      frames: 3,
      references: EXAMPLE_REFERENCES,
    });

    expect(screen.getByTestId("step-indicator")).toHaveTextContent("Step 1 of 5");
    let cards = screen.getAllByTestId("frame-card");
    expect(cards[0]).toHaveTextContent("7");
    expect(cards[1]).toHaveTextContent("empty");
    expect(cards[2]).toHaveTextContent("empty");
    expect(cards[0]).toHaveClass("ring-sky-500");
    expect(screen.getByText("Reference #1: page 7")).toBeInTheDocument();
    expect(screen.getByText(/loaded into empty frame 0/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByTestId("step-indicator")).toHaveTextContent("Step 2 of 5");
    cards = screen.getAllByTestId("frame-card");
    expect(cards[1]).toHaveTextContent("0");
    expect(cards[1]).toHaveClass("ring-sky-500");

    fireEvent.click(screen.getByRole("button", { name: "Last" }));
    expect(screen.getByTestId("step-indicator")).toHaveTextContent("Step 5 of 5");
    expect(screen.getByText("Reference #5: page 0")).toBeInTheDocument();
    cards = screen.getAllByTestId("frame-card");
    expect(cards[0]).toHaveTextContent("7");
    expect(cards[1]).toHaveTextContent("0");
    expect(cards[2]).toHaveTextContent("1");
    expect(cards[1]).toHaveClass("ring-emerald-500");
    expect(screen.getByRole("link", { name: /Export JSON/i })).toHaveAttribute(
      "href",
      "/api/simulations/sim-vm-12345678/export?format=json",
    );

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByTestId("step-indicator")).toHaveTextContent("Step 4 of 5");

    fireEvent.click(screen.getByRole("button", { name: "3" }));
    expect(screen.getByTestId("step-indicator")).toHaveTextContent("Step 3 of 5");
    expect(screen.getByText("Reference #3: page 7")).toBeInTheDocument();
    expect(screen.getAllByText("Hit").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByTestId("frame-card")[0]).toHaveClass("ring-emerald-500");
  });

  it("sends the selected algorithm and frame count and handles replaced pages", async () => {
    const replaced = runResponse({
      algorithm: "optimal",
      frames: 2,
      hits: 1,
      faults: 4,
      hit_ratio: 0.2,
      fault_ratio: 0.8,
      steps: [
        {
          step: 1,
          page: 9,
          hit: false,
          fault: true,
          replaced_page: 7,
          frame_index: 0,
          frames_before: [7, 0],
          frames_after: [9, 0],
        },
      ],
    });
    mocks.runVirtualMemory.mockResolvedValueOnce(replaced);
    renderPage();
    await screen.findByText("FIFO evicts the page loaded first.");

    fireEvent.change(screen.getByLabelText("Page replacement algorithm"), {
      target: { value: "optimal" },
    });
    expect(await screen.findByText("Optimal evicts the page used farthest in the future.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Frame count"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Reference string"), {
      target: { value: "9, 0, 1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Run simulation/i }));

    expect(await screen.findByRole("heading", { name: "Simulation results" })).toBeInTheDocument();
    expect(mocks.runVirtualMemory).toHaveBeenCalledWith({
      algorithm: "optimal",
      frames: 2,
      references: [9, 0, 1],
    });
    expect(screen.getAllByTestId("frame-card")).toHaveLength(2);
    expect(screen.getAllByTestId("frame-card")[0]).toHaveTextContent("9");
    expect(screen.getAllByTestId("frame-card")[0]).toHaveClass("ring-amber-500");
    expect(screen.getByText("Reference #1: page 9")).toBeInTheDocument();
    expect(screen.getByText(/replaced page 7 in frame 0/)).toBeInTheDocument();
  });

  it("shows an error state when the engine call fails and retries", async () => {
    mocks.runVirtualMemory
      .mockRejectedValueOnce(
        new ApiError(503, "engine_unavailable", "The C++ engine is unavailable."),
      )
      .mockResolvedValueOnce(runResponse());
    renderPage();
    await screen.findByText("FIFO evicts the page loaded first.");

    fireEvent.click(screen.getByRole("button", { name: /Run simulation/i }));
    expect(
      await screen.findByText("The page replacement simulation could not be completed"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Simulation results" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Try again/i }));
    expect(await screen.findByRole("heading", { name: "Simulation results" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.runVirtualMemory).toHaveBeenCalledTimes(2));
  });

  it("shows a fallback note and retry control when algorithm metadata fails to load", async () => {
    mocks.listAlgorithms.mockRejectedValueOnce(new ApiError(500, "internal_error", "Metadata offline."));
    renderPage();
    expect(await screen.findByText(/Algorithm metadata could not be loaded/)).toBeInTheDocument();
    expect(screen.getByText(/First-In First-Out replaces the page/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });
});
