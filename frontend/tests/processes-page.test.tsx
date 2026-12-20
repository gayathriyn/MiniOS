import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProcessesPage from "@/app/processes/page";
import { ToastProvider } from "@/hooks/useToast";
import { ApiError } from "@/lib/api";
import type {
  ProcessDetail,
  ProcessMutationResponse,
  ProcessSummary,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  listProcesses: vi.fn(),
  getProcess: vi.fn(),
  createProcess: vi.fn(),
  transitionProcess: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listProcesses: mocks.listProcesses,
      getProcess: mocks.getProcess,
      createProcess: mocks.createProcess,
      transitionProcess: mocks.transitionProcess,
    },
  };
});

function detail(overrides: Partial<ProcessDetail> = {}): ProcessDetail {
  const state = overrides.state ?? "NEW";
  return {
    id: "proc-1",
    name: "worker-1",
    state,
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

function summary(process: ProcessDetail): ProcessSummary {
  return {
    id: process.id,
    name: process.name,
    state: process.state,
    priority: process.priority,
    created_at: process.created_at,
    updated_at: process.updated_at,
  };
}

function mutation(process: ProcessDetail): ProcessMutationResponse {
  return {
    simulation_id: "sim-process-12345678",
    created_at: "2026-01-01T00:00:00Z",
    duration_ms: 0.6,
    process,
  };
}

function renderPage() {
  return render(
    <ToastProvider>
      <ProcessesPage />
    </ToastProvider>,
  );
}

describe("ProcessesPage", () => {
  const initial = detail();
  const admitted = detail({
    state: "READY",
    events: [
      ...initial.events,
      {
        id: 2,
        action: "admit",
        from_state: "NEW",
        to_state: "READY",
        timestamp: "2026-01-01T00:01:00Z",
        note: "Process moved from NEW to READY.",
      },
    ],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listProcesses.mockResolvedValue([summary(initial)]);
    mocks.getProcess.mockResolvedValue(initial);
    mocks.transitionProcess.mockResolvedValue(mutation(admitted));
    mocks.createProcess.mockResolvedValue(mutation(detail({ id: "proc-2", name: "worker-2" })));
  });

  it("loads the selected process, highlights its state and applies valid transitions", async () => {
    renderPage();
    expect(await screen.findByTestId("process-detail")).toBeInTheDocument();
    expect(mocks.getProcess).toHaveBeenCalledWith("proc-1");
    expect(
      screen.getByTestId("lifecycle-diagram").getAttribute("aria-label"),
    ).toContain("currently NEW");

    const detailPanel = screen.getByTestId("process-detail");
    expect(within(detailPanel).getByRole("button", { name: "Admit" })).toBeEnabled();
    expect(within(detailPanel).getByRole("button", { name: "Dispatch" })).toBeDisabled();
    expect(within(detailPanel).getByRole("button", { name: "Block" })).toBeDisabled();
    expect(within(detailPanel).getByText("Process created.")).toBeInTheDocument();

    fireEvent.click(within(detailPanel).getByRole("button", { name: "Admit" }));
    await waitFor(() =>
      expect(mocks.transitionProcess).toHaveBeenCalledWith("proc-1", "admit"),
    );
    await waitFor(() =>
      expect(within(detailPanel).getByRole("button", { name: "Dispatch" })).toBeEnabled(),
    );
    expect(within(detailPanel).getByRole("button", { name: "Admit" })).toBeDisabled();
    expect(within(detailPanel).getByText("Process moved from NEW to READY.")).toBeInTheDocument();
    expect(within(detailPanel).getByText("NEW → READY")).toBeInTheDocument();
    expect(
      screen.getByTestId("lifecycle-diagram").getAttribute("aria-label"),
    ).toContain("currently READY");
  });

  it("shows a backend rejection without changing the process state", async () => {
    mocks.transitionProcess.mockRejectedValueOnce(
      new ApiError(409, "invalid_transition", "Action 'admit' is not allowed from state READY."),
    );
    renderPage();
    const detailPanel = await screen.findByTestId("process-detail");

    fireEvent.click(within(detailPanel).getByRole("button", { name: "Admit" }));
    expect(
      await within(detailPanel).findByText(
        "Action 'admit' is not allowed from state READY.",
      ),
    ).toBeInTheDocument();
    expect(within(detailPanel).getByRole("alert")).toHaveTextContent("not allowed");
    expect(within(detailPanel).getByRole("button", { name: "Admit" })).toBeEnabled();
    expect(within(detailPanel).getByRole("button", { name: "Dispatch" })).toBeDisabled();
    expect(
      screen.getByTestId("lifecycle-diagram").getAttribute("aria-label"),
    ).toContain("currently NEW");
  });

  it("creates a simulated process, selects it and validates the form first", async () => {
    const created = detail({ id: "proc-2", name: "worker-2", priority: 4 });
    mocks.getProcess.mockImplementation(async (id: string) => (id === "proc-2" ? created : initial));
    renderPage();
    await screen.findByTestId("process-detail");

    fireEvent.change(screen.getByLabelText("Process name"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: /Create process/i }));
    expect(
      await screen.findByText("Process name must be between 1 and 64 characters."),
    ).toBeInTheDocument();
    expect(mocks.createProcess).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Process name"), { target: { value: "worker-2" } });
    fireEvent.change(screen.getByLabelText("Priority"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /Create process/i }));

    await waitFor(() =>
      expect(mocks.createProcess).toHaveBeenCalledWith({ name: "worker-2", priority: 4 }),
    );
    await waitFor(() => expect(mocks.getProcess).toHaveBeenCalledWith("proc-2"));
    await waitFor(() =>
      expect(screen.getByTestId("process-detail")).toHaveTextContent("worker-2"),
    );
    const selectedButton = screen
      .getAllByRole("button")
      .find((button) => button.getAttribute("aria-pressed") === "true");
    expect(selectedButton).toHaveTextContent("worker-2");
    expect(screen.getByTestId("process-detail")).toHaveTextContent("priority 4");
  });
});
