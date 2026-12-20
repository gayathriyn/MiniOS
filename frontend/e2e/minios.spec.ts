import fs from "node:fs";

import { expect, test, type Page } from "@playwright/test";

test.describe.configure({ mode: "serial" });

function metricCard(page: Page, label: string) {
  return page
    .locator("div.rounded-2xl")
    .filter({ has: page.getByText(label, { exact: true }) })
    .first();
}

test.describe("MiniOS end-to-end workflows", () => {
  test("1. dashboard loads real backend and engine status", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "MiniOS dashboard" })).toBeVisible();
    await expect(page.getByText(/C\+\+ engine connected\./)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent simulation activity" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Scheduling statistics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Memory allocation summary" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Page replacement statistics" })).toBeVisible();
    await expect(page.getByText("Quick actions")).toBeVisible();
  });

  test("2-3. add a process, execute FCFS and export the simulation JSON", async ({ page }) => {
    await page.goto("/scheduling");
    await expect(page.getByRole("heading", { name: "CPU scheduling lab" })).toBeVisible();
    await expect(page.getByLabel("Scheduling algorithm", { exact: true })).toHaveValue("fcfs");
    await expect(page.getByLabel("Process 1 burst time")).toHaveValue("5");

    await page.getByRole("button", { name: "Add process" }).click();
    await expect(page.getByLabel("Process 4 ID")).toBeVisible();
    await page.getByLabel("Process 4 ID").fill("P4");
    await page.getByLabel("Process 4 arrival time").fill("4");
    await page.getByLabel("Process 4 burst time").fill("2");
    await page.getByLabel("Process 4 priority").fill("1");

    await page.getByRole("button", { name: /Execute simulation/i }).click();
    await expect(page.getByRole("heading", { name: "Schedule results" })).toBeVisible();
    await expect(page.getByTestId("gantt-segment")).toHaveCount(4);
    await expect(page.getByRole("region", { name: "Schedule results" }).getByText("First Come First Served")).toBeVisible();
    await expect(page.getByRole("region", { name: "Schedule results" }).getByRole("cell", { name: "P4", exact: true })).toBeVisible();
    await expect(metricCard(page, "Avg waiting time")).toContainText("5.5");
    await expect(metricCard(page, "CPU utilization")).toContainText("100.0%");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: /Export JSON/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^minios-schedule-[\w-]+\.json$/);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const exported = JSON.parse(fs.readFileSync(filePath as string, "utf8")) as {
      kind: string;
      input: { algorithm: string; processes: unknown[] };
      result: { gantt: unknown[]; metrics: { average_waiting_time: number } };
    };
    expect(exported.kind).toBe("schedule");
    expect(exported.input.algorithm).toBe("fcfs");
    expect(exported.input.processes).toHaveLength(4);
    expect(exported.result.gantt).toHaveLength(4);
    expect(exported.result.metrics.average_waiting_time).toBe(5.5);
  });

  test("4. execute Round Robin with a two-unit quantum", async ({ page }) => {
    await page.goto("/scheduling");
    await expect(page.getByLabel("Scheduling algorithm", { exact: true })).toHaveValue("fcfs");
    await expect(page.getByLabel("Process 1 burst time")).toHaveValue("5");
    await page.getByLabel("Scheduling algorithm", { exact: true }).selectOption("round_robin");
    await page.getByLabel("Round Robin quantum", { exact: true }).fill("2");
    await expect(page.getByLabel("Scheduling algorithm", { exact: true })).toHaveValue("round_robin");
    await page.getByRole("button", { name: /Execute simulation/i }).click();

    await expect(page.getByRole("heading", { name: "Schedule results" })).toBeVisible();
    await expect(page.getByText("quantum 2", { exact: true })).toBeVisible();
    await expect(page.getByTestId("gantt-segment")).toHaveCount(8);
    await expect(metricCard(page, "Avg waiting time")).toContainText("6");
    await expect(metricCard(page, "Avg turnaround time")).toContainText("11.33");
    await expect(metricCard(page, "Context switches")).toContainText("7");
    await expect(page.getByRole("cell", { name: "P2", exact: true }).first()).toBeVisible();
  });

  test("5. compare all six scheduling algorithms on one workload", async ({ page }) => {
    await page.goto("/compare");
    await expect(page.getByRole("heading", { name: "Compare scheduling algorithms" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Run comparison" }).click();

    await expect(page.getByRole("heading", { name: "Algorithm comparison" })).toBeVisible();
    await expect(page.getByTestId("comparison-chart")).toBeVisible();
    await expect(
      page.getByText(/The best algorithm depends on the workload\./),
    ).toBeVisible();
    const resultRows = page.locator('section[aria-label="Algorithm comparison results"] tbody tr');
    await expect(resultRows).toHaveCount(6);
    await expect(page.getByText("Best").first()).toBeVisible();
    await expect(
      page.locator('section[aria-label="Algorithm comparison results"]').getByRole("link", {
        name: /Export CSV/i,
      }),
    ).toBeVisible();
  });

  test("6. create a memory pool, allocate for two processes and release one", async ({ page }) => {
    await page.goto("/memory");
    await expect(page.getByRole("heading", { name: "Memory management lab" })).toBeVisible();

    const createPoolButton = page.getByRole("button", { name: "Create pool", exact: true });
    const newPoolButton = page.getByRole("button", { name: "New pool", exact: true });
    await expect(createPoolButton.or(newPoolButton)).toBeVisible();
    if (!(await createPoolButton.isVisible())) {
      await newPoolButton.click();
    }
    await expect(createPoolButton).toBeVisible();
    const poolName = `e2e-pool-${Date.now()}`;
    await page.getByLabel("Pool name").fill(poolName);
    await page.getByLabel("Total size (bytes)", { exact: true }).fill("1000");
    await page.getByLabel("Allocation unit (bytes)", { exact: true }).fill("8");
    await createPoolButton.click();

    await expect(page.getByRole("heading", { name: "Memory map" })).toBeVisible();
    await expect(page.getByTestId("memory-block")).toHaveCount(1);

    const map = page.getByTestId("memory-map");
    await page.getByLabel("Process ID", { exact: true }).fill("A");
    await page.getByLabel("Size (bytes)", { exact: true }).fill("200");
    await page.getByLabel("Allocation strategy", { exact: true }).selectOption("first_fit");
    await page.getByRole("button", { name: "Allocate", exact: true }).click();
    await expect(map.getByRole("cell", { name: "A", exact: true })).toBeVisible();
    await expect(page.getByTestId("memory-block")).toHaveCount(2);
    await expect(metricCard(page, "Allocated")).toContainText("200 B");

    await page.getByLabel("Process ID", { exact: true }).fill("B");
    await page.getByLabel("Size (bytes)", { exact: true }).fill("300");
    await page.getByLabel("Allocation strategy", { exact: true }).selectOption("best_fit");
    await page.getByRole("button", { name: "Allocate", exact: true }).click();
    await expect(map.getByRole("cell", { name: "B", exact: true })).toBeVisible();
    await expect(page.getByTestId("memory-block")).toHaveCount(3);
    await expect(metricCard(page, "Free")).toContainText("496 B");
    await expect(metricCard(page, "Largest free block")).toContainText("496 B");
    await expect(metricCard(page, "Internal fragmentation")).toContainText("4 B");

    await page.getByLabel("Process to release", { exact: true }).selectOption("A");
    await page.getByRole("button", { name: "Release memory", exact: true }).click();
    await expect(map.getByRole("cell", { name: "A", exact: true })).toHaveCount(0);
    await expect(map.getByRole("cell", { name: "B", exact: true })).toBeVisible();
    await expect(page.getByTestId("memory-block")).toHaveCount(3);
    await expect(metricCard(page, "Free")).toContainText("696 B");
    await expect(page.getByText("Released", { exact: true }).first()).toBeVisible();
  });

  test("7. run FIFO page replacement and step through the frames", async ({ page }) => {
    await page.goto("/virtual-memory");
    await expect(page.getByRole("heading", { name: "Virtual memory lab" })).toBeVisible();
    await expect(page.getByText("Hits do not change the eviction order.")).toBeVisible();
    await expect(page.getByLabel("Reference string", { exact: true })).toHaveValue(/7, 0, 1, 2/);
    await page.getByRole("button", { name: "Run simulation", exact: true }).click();

    await expect(page.getByRole("heading", { name: "Simulation results" })).toBeVisible();
    const indicator = page.getByTestId("step-indicator");
    await expect(indicator).toHaveText("Step 1 of 20");
    const frames = page.getByTestId("frame-card");
    await expect(frames).toHaveCount(3);
    await expect(frames.nth(0)).toContainText("7");
    await expect(frames.nth(1)).toContainText("empty");

    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(indicator).toHaveText("Step 2 of 20");
    await expect(frames.nth(1)).toContainText("0");

    await page.getByRole("button", { name: "Last", exact: true }).click();
    await expect(indicator).toHaveText("Step 20 of 20");
    await expect(metricCard(page, "Page faults")).toContainText("15");
    await expect(metricCard(page, "Page hits")).toContainText("5");
    await expect(metricCard(page, "Fault ratio")).toContainText("75.0%");
    await expect(metricCard(page, "Hit ratio")).toContainText("25.0%");
  });

  test("8. analyze a deadlock and run Banker's safety check", async ({ page }) => {
    await page.goto("/deadlock");
    await expect(page.getByRole("heading", { name: "Deadlock analysis" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("allocation-0-0")).toHaveValue("1");

    await page.getByRole("button", { name: /Run detection/i }).click();
    await expect(page.getByRole("heading", { name: "Deadlock detection result" })).toBeVisible();
    await expect(page.getByText("Deadlock detected", { exact: true })).toBeVisible();
    await expect(page.getByTestId("resource-graph")).toBeVisible();
    await expect(page.getByText("P0 → B → P1 → A → P0")).toBeVisible();

    await page.getByRole("button", { name: /Banker's algorithm/i }).click();
    await expect(page.getByTestId("maximum-0-0")).toHaveValue("7");
    await page.getByRole("button", { name: /Run Banker's safety check/i }).click();
    await expect(
      page.getByRole("heading", { name: /Banker's safety check result/i }),
    ).toBeVisible();
    await expect(page.getByText("Safe state", { exact: true })).toBeVisible();
    const sequence = page.getByTestId("sequence-chips");
    for (const name of ["P1", "P3", "P0", "P2", "P4"]) {
      await expect(sequence.getByText(name, { exact: true })).toBeVisible();
    }
    await expect(page.getByTestId("need-matrix")).toBeVisible();
  });

  test("9. history detail, settings persistence and documentation page", async ({ page }) => {
    await page.goto("/history");
    await expect(page.getByRole("heading", { name: "Simulation history" })).toBeVisible();
    const table = page.getByTestId("history-table");
    await expect(table).toBeVisible();
    const firstRow = table.locator("tbody tr").first();
    await expect(firstRow).toBeVisible();
    await page.getByRole("button", { name: /^View simulation:/ }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Summary", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Engine result", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("link", { name: /Export JSON/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^System/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /^Dark/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Dark/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: /^Light/ }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    await page.goto("/docs");
    await expect(page.getByRole("heading", { name: "MiniOS documentation" })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Documentation sections" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Algorithms", exact: true }).click();
    await expect(page.locator("#algorithms")).toBeInViewport();
    await expect(page.locator("#algorithms")).toContainText(/CPU scheduling/i);
    await page.getByRole("link", { name: "Troubleshooting", exact: true }).click();
    await expect(page.locator("#troubleshooting")).toContainText(/C\+\+ engine unavailable/i);
  });
});
