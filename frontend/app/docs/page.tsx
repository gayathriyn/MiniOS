import { AlertTriangle, ArrowRight, ExternalLink, Terminal } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_DOCS_URL } from "@/lib/api";

const TOC = [
  { id: "overview", label: "Overview" },
  { id: "architecture", label: "Architecture" },
  { id: "algorithms", label: "Algorithms" },
  { id: "api", label: "API reference" },
  { id: "testing", label: "Testing" },
  { id: "design", label: "Design decisions" },
  { id: "limitations", label: "Known limitations" },
  { id: "troubleshooting", label: "Troubleshooting" },
];

const tableClass = "w-full min-w-[620px] border-collapse text-left text-xs";
const thClass =
  "border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400";
const tdClass = "border-b border-slate-100 px-3 py-2 align-top text-slate-600 last:border-0 dark:border-slate-800 dark:text-slate-300";
const codeClass =
  "rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-800 dark:bg-slate-800 dark:text-slate-200";
const preClass =
  "overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-800";

const cpuAlgorithms = [
  ["FCFS", "No", "Arrival order. Non-preemptive and simple; long jobs can delay short ones.", "O(n log n) sort + O(n) simulation"],
  ["SJF (non-preemptive)", "No", "Smallest burst among arrived processes; runs to completion.", "O(n²) selection"],
  ["SRTF", "Yes", "Preempts when a new arrival has strictly smaller remaining time.", "O(n²) selection"],
  ["Round Robin", "Yes", "FIFO ready queue with a fixed quantum. New arrivals at a quantum boundary enter before the expired process is requeued.", "Event-driven slices; O(n log n + slices)"],
  ["Priority (non-preemptive)", "No", "Lowest numeric priority value runs to completion.", "O(n²) selection"],
  ["Priority (preemptive)", "Yes", "Strictly higher priority (lower number) preempts the running process.", "O(n²) selection"],
];

const memoryStrategies = [
  ["First Fit", "Lowest-address free block that is large enough.", "Fast placement; tends to leave small holes near the start of memory."],
  ["Best Fit", "Smallest free block that fits the rounded request.", "Leaves small remainders and inspects every free block."],
  ["Worst Fit", "Largest free block that fits the rounded request.", "Leaves larger remainders that may fit future requests."],
];

const vmAlgorithms = [
  ["FIFO", "Evicts the page loaded first; hits do not change eviction order.", "O(r × f) linear frame lookup; can show Belady's anomaly."],
  ["LRU", "Evicts the page whose most recent use is farthest in the past.", "O(r × f) linear frame lookup; tracks recency."],
  ["Optimal", "Evicts the page used farthest in the future, or never again.", "O(r² × f) worst case; needs future knowledge, so it is a benchmark only."],
];

const transitions = [
  ["NEW", "admit", "READY"],
  ["READY", "dispatch", "RUNNING"],
  ["RUNNING", "preempt", "READY"],
  ["RUNNING", "block", "WAITING"],
  ["WAITING", "unblock", "READY"],
  ["RUNNING", "terminate", "TERMINATED"],
];

const endpoints: Array<{ method: string; path: string; purpose: string }> = [
  { method: "GET", path: "/api/health", purpose: "Service, database and C++ engine health." },
  { method: "GET", path: "/api/dashboard", purpose: "Aggregated simulation, scheduling, memory, paging, process and deadlock statistics." },
  { method: "GET", path: "/api/scheduling/algorithms", purpose: "Metadata for the six scheduling algorithms." },
  { method: "POST", path: "/api/scheduling/run", purpose: "Run one scheduling algorithm through the C++ engine." },
  { method: "POST", path: "/api/scheduling/compare", purpose: "Run several algorithms on identical input; stores all results in one simulation record." },
  { method: "GET", path: "/api/memory/strategies", purpose: "Metadata for First Fit, Best Fit and Worst Fit." },
  { method: "GET", path: "/api/memory/pools", purpose: "List memory pools with current block maps and metrics." },
  { method: "POST", path: "/api/memory/pools", purpose: "Create a memory pool and snapshot it through the engine." },
  { method: "GET", path: "/api/memory/pools/{id}", purpose: "Fetch one pool with a fresh engine-computed snapshot." },
  { method: "POST", path: "/api/memory/pools/{id}/allocate", purpose: "Allocate a contiguous block using a chosen strategy." },
  { method: "POST", path: "/api/memory/pools/{id}/release", purpose: "Release every block owned by a process and coalesce free space." },
  { method: "GET", path: "/api/virtual-memory/algorithms", purpose: "Metadata for FIFO, LRU and Optimal." },
  { method: "POST", path: "/api/virtual-memory/run", purpose: "Run step-by-step page replacement on a reference string." },
  { method: "GET", path: "/api/processes", purpose: "List simulated processes." },
  { method: "POST", path: "/api/processes", purpose: "Create a simulated process in state NEW." },
  { method: "GET", path: "/api/processes/{id}", purpose: "Get one simulated process with its event history." },
  { method: "POST", path: "/api/processes/{id}/transition", purpose: "Apply a lifecycle action; invalid transitions return 409 and are not recorded." },
  { method: "POST", path: "/api/deadlock/detect", purpose: "Work-based deadlock detection plus resource-allocation graph cycles." },
  { method: "POST", path: "/api/deadlock/bankers", purpose: "Banker's safety check with Need matrix and safe sequence." },
  { method: "GET", path: "/api/simulations", purpose: "List simulation history with optional kind filter and pagination." },
  { method: "GET", path: "/api/simulations/{id}", purpose: "Fetch stored input, summary and full result for one simulation." },
  { method: "GET", path: "/api/simulations/{id}/export", purpose: "Export one simulation as JSON or CSV." },
  { method: "GET", path: "/api/simulations/export", purpose: "Export the filtered simulation history as JSON or CSV." },
];

function DocSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{title}</CardTitle>
            {description ? <CardDescription>{description}</CardDescription> : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {children}
        </CardContent>
      </Card>
    </section>
  );
}

export default function DocsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Documentation"
        title="MiniOS documentation"
        description="Architecture, algorithm notes, API reference, testing commands, design decisions and troubleshooting for the MiniOS simulator."
        actions={
          <a
            href={API_DOCS_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Open Swagger API docs
          </a>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Documentation sections" className="lg:sticky lg:top-24 lg:self-start">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
            On this page
          </p>
          <ul className="flex flex-wrap gap-1.5 lg:flex-col">
            {TOC.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="block rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-slate-300 dark:hover:bg-sky-950/50 dark:hover:text-sky-200"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-4 hidden rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-500 lg:block dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            The repository <code className={codeClass}>docs/</code> folder contains the long-form
            Markdown versions of these notes.
          </p>
        </nav>

        <div className="min-w-0 space-y-6">
          <DocSection id="overview" title="Overview" description="What MiniOS is — and what it is not.">
            <p>
              MiniOS is an operating-system resource management and systems engineering simulator.
              It is a portfolio-grade full-stack application that executes real algorithms in a
              compiled C++20 engine and exposes them through a FastAPI backend and a Next.js
              dashboard.
            </p>
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                <strong>MiniOS is a simulator, not an operating-system kernel.</strong> It never
                schedules real threads, allocates real physical memory, replaces real pages or
                manipulates real processes. Every result describes a simulated workload submitted to
                the C++ engine.
              </p>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed">
              <li>Six CPU scheduling algorithms with Gantt charts, per-process timings and summary metrics.</li>
              <li>Contiguous memory allocation with First Fit, Best Fit and Worst Fit, block maps and fragmentation metrics.</li>
              <li>FIFO, LRU and Optimal page replacement with step-by-step frame inspection.</li>
              <li>A validated process lifecycle state machine with event history.</li>
              <li>Work-based deadlock detection, resource-allocation graph cycles and Banker&apos;s safety check.</li>
              <li>Persistent simulation history with JSON and CSV export.</li>
            </ul>
          </DocSection>

          <DocSection id="architecture" title="Architecture" description="How requests flow from the browser to the C++ engine.">
            <div className="flex flex-col gap-2 md:flex-row md:items-stretch">
              {[
                ["Next.js frontend", "React 19, TypeScript, Tailwind CSS, Recharts. Renders dashboards and lab controls."],
                ["Next.js /api proxy", "Forwards /api/* requests to the FastAPI backend (BACKEND_URL, default http://127.0.0.1:8000)."],
                ["FastAPI backend", "Validates requests with Pydantic, persists records in SQLite via SQLAlchemy and calls the engine."],
                ["C++20 engine + SQLite", "Compiled minios-engine reads one JSON request from stdin and writes one JSON response to stdout."],
              ].map(([title, text], index) => (
                <div key={title} className="flex flex-1 flex-col gap-2 md:flex-row md:items-center">
                  <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {title}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {text}
                    </p>
                  </div>
                  {index < 3 ? (
                    <ArrowRight
                      className="mx-auto h-4 w-4 shrink-0 rotate-90 text-slate-400 md:rotate-0"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              ))}
            </div>
            <p className="text-xs leading-relaxed">
              The backend launches the engine with an explicit argument list (never a shell), sends
              the request JSON over stdin, enforces a timeout (default 5 seconds) and request size
              limit (default 1,000,000 bytes), then parses a single JSON envelope:{" "}
              <code className={codeClass}>{`{ "ok": true, "data": ... }`}</code> or{" "}
              <code className={codeClass}>{`{ "ok": false, "error": { "code", "message" } }`}</code>.
              If the engine is missing or fails, the API returns a structured error; it never
              substitutes hardcoded results.
            </p>
            <p className="text-xs leading-relaxed">
              Simulated domain state (process records, memory pools, simulation history) is stored
              in SQLite. Memory pools and process events are persisted by the backend, while the
              engine remains the source of truth for algorithm results. The C++ engine uses vendored
              nlohmann/json for protocol parsing and GoogleTest for its unit tests.
            </p>
          </DocSection>

          <DocSection id="algorithms" title="Algorithms" description="What is implemented in C++, with complexity notes.">
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                CPU scheduling
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className={tableClass}>
                  <thead>
                    <tr>
                      <th scope="col" className={thClass}>Algorithm</th>
                      <th scope="col" className={thClass}>Preemptive</th>
                      <th scope="col" className={thClass}>Behaviour</th>
                      <th scope="col" className={thClass}>Time complexity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cpuAlgorithms.map(([name, preemptive, behaviour, complexity]) => (
                      <tr key={name}>
                        <th scope="row" className={`${tdClass} font-semibold text-slate-900 dark:text-slate-100`}>
                          {name}
                        </th>
                        <td className={tdClass}>
                          <Badge tone={preemptive === "Yes" ? "accent" : "neutral"}>{preemptive}</Badge>
                        </td>
                        <td className={tdClass}>{behaviour}</td>
                        <td className={`${tdClass} whitespace-nowrap font-mono text-[11px]`}>{complexity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs leading-relaxed">
                Scheduling is event-driven with integer time units. Ties are deterministic: arrival
                time then input order for FCFS/SJF; shortest burst or remaining time then arrival
                time then input order for SJF/SRTF; lower numeric priority then arrival time then
                input order for priority algorithms. Equal priority never preempts. Context switches
                count transitions between different processes, excluding the initial dispatch. CPU
                utilization is busy time divided by total time from the first arrival through the
                last completion.
              </p>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Memory management
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className={tableClass}>
                  <thead>
                    <tr>
                      <th scope="col" className={thClass}>Strategy</th>
                      <th scope="col" className={thClass}>Placement rule</th>
                      <th scope="col" className={thClass}>Trade-off</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memoryStrategies.map(([name, rule, tradeoff]) => (
                      <tr key={name}>
                        <th scope="row" className={`${tdClass} font-semibold text-slate-900 dark:text-slate-100`}>
                          {name}
                        </th>
                        <td className={tdClass}>{rule}</td>
                        <td className={tdClass}>{tradeoff}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs leading-relaxed">
                A pool starts as one free block. Requests round up to a multiple of the pool&apos;s
                allocation unit; the rounded size is allocated. Internal fragmentation is the sum of{" "}
                <code className={codeClass}>allocated size − requested size</code> over allocated
                blocks. External fragmentation is{" "}
                <code className={codeClass}>total free − largest free block</code>. Releasing a
                process frees every block it owns and coalesces adjacent free blocks. A request
                fails with a structured error when no single free block is large enough.
              </p>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Virtual memory
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className={tableClass}>
                  <thead>
                    <tr>
                      <th scope="col" className={thClass}>Algorithm</th>
                      <th scope="col" className={thClass}>Victim selection</th>
                      <th scope="col" className={thClass}>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vmAlgorithms.map(([name, rule, notes]) => (
                      <tr key={name}>
                        <th scope="row" className={`${tdClass} font-semibold text-slate-900 dark:text-slate-100`}>
                          {name}
                        </th>
                        <td className={tdClass}>{rule}</td>
                        <td className={tdClass}>{notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs leading-relaxed">
                Each run returns a step record per reference containing whether it was a hit or
                fault, the accessed frame, any replaced page, and the frames before and after. Hit
                ratio is hits divided by references; fault ratio is faults divided by references.
              </p>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Process lifecycle
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full max-w-xl border-collapse text-left text-xs">
                  <thead>
                    <tr>
                      <th scope="col" className={thClass}>Current state</th>
                      <th scope="col" className={thClass}>Action</th>
                      <th scope="col" className={thClass}>Next state</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transitions.map(([from, action, to]) => (
                      <tr key={`${from}-${action}`}>
                        <td className={`${tdClass} font-mono font-semibold text-slate-900 dark:text-slate-100`}>{from}</td>
                        <td className={`${tdClass} font-mono`}>{action}</td>
                        <td className={`${tdClass} font-mono`}>{to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs leading-relaxed">
                Every other state/action pair is rejected as{" "}
                <code className={codeClass}>invalid_transition</code>. Rejected transitions are not
                added to event history. Process records exist only in the MiniOS database.
              </p>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Deadlock detection and Banker&apos;s algorithm
              </h3>
              <p className="text-xs leading-relaxed">
                Detection starts with <code className={codeClass}>Work = Available</code> and adds a
                process&apos;s Allocation to Work whenever its full Request fits. Unfinished
                processes are reported as deadlocked. The engine also builds the resource-allocation
                graph and reports directed cycles for diagnosis.
              </p>
              <p className="mt-2 text-xs leading-relaxed">
                Banker&apos;s algorithm computes{" "}
                <code className={codeClass}>Need = Maximum − Allocation</code> and repeatedly selects
                a process whose Need fits in Work, adds its Allocation, and records the safe
                sequence. A run fails validation if Allocation exceeds Maximum for any resource.
              </p>
              <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2.5 text-xs leading-relaxed text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
                <strong>Unsafe ≠ deadlocked.</strong> A confirmed deadlock exists when processes cannot
                finish with the current available resources and pending requests. An unsafe
                Banker&apos;s state means no completion order can guarantee every process its maximum
                claim; a deadlock may happen later, but it is not proven to exist now.
              </p>
            </div>
          </DocSection>

          <DocSection
            id="api"
            title="API reference"
            description="REST endpoints exposed by the FastAPI backend under /api. Interactive docs are available through Swagger."
          >
            <p className="text-xs leading-relaxed">
              Errors use the envelope{" "}
              <code className={codeClass}>{`{ "error": { "code", "message", "details"? } }`}</code>.{" "}
              <code className={codeClass}>400</code> covers malformed requests,{" "}
              <code className={codeClass}>404</code> missing resources,{" "}
              <code className={codeClass}>409</code> invalid process transitions,{" "}
              <code className={codeClass}>413</code> oversized bodies,{" "}
              <code className={codeClass}>422</code> schema validation and{" "}
              <code className={codeClass}>503</code> engine unavailability.
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className={thClass}>Method</th>
                    <th scope="col" className={thClass}>Endpoint</th>
                    <th scope="col" className={thClass}>Purpose</th>
                  </tr>
                </thead>
                <tbody>
                  {endpoints.map((endpoint) => (
                    <tr key={`${endpoint.method}-${endpoint.path}`}>
                      <td className={`${tdClass} whitespace-nowrap`}>
                        <Badge tone={endpoint.method === "GET" ? "info" : "accent"}>
                          {endpoint.method}
                        </Badge>
                      </td>
                      <td className={`${tdClass} whitespace-nowrap font-mono text-[11px] text-slate-900 dark:text-slate-100`}>
                        {endpoint.path}
                      </td>
                      <td className={tdClass}>{endpoint.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <a
              href={API_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open the interactive OpenAPI documentation
            </a>
          </DocSection>

          <DocSection id="testing" title="Testing" description="Automated checks across all three layers.">
            <p className="text-xs leading-relaxed">
              The repository includes GoogleTest unit tests for the C++ algorithms, Pytest + HTTPX
              backend unit, integration, database, timeout and engine-communication tests, Vitest +
              React Testing Library frontend tests, and Playwright end-to-end workflows. Every test
              asserts real behaviour; none are placeholders.
            </p>
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/40">
              <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" aria-hidden="true" />
              <div className="min-w-0 space-y-2">
                <p className="font-semibold text-slate-800 dark:text-slate-100">Typical commands (from the MiniOS repository root)</p>
                <pre className={preClass}>{`# C++ engine
cmake -S engine -B engine/build -DMINIOS_BUILD_TESTS=ON
cmake --build engine/build
ctest --test-dir engine/build --output-on-failure

# Backend (with the Python virtual environment active)
pytest backend/tests -q

# Frontend
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e`}</pre>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  On Windows, run the same commands in PowerShell after installing CMake, a C++20
                  compiler, Python 3.12+ and Node.js. The <code className={codeClass}>scripts/</code>{" "}
                  folder provides PowerShell helpers. The Playwright suite needs the backend
                  running and a Chromium browser installed (<code className={codeClass}>npx playwright install chromium</code>).
                </p>
              </div>
            </div>
          </DocSection>

          <DocSection id="design" title="Design decisions" description="Why the project is built this way.">
            <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed">
              <li>
                <strong className="text-slate-900 dark:text-slate-100">Algorithms stay in C++.</strong>{" "}
                The backend never recomputes scheduling, allocation, paging, lifecycle or deadlock
                results in Python. It validates input, invokes the compiled engine over JSON
                stdin/stdout and stores the real response.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-100">No silent fallbacks.</strong>{" "}
                If the engine binary is missing or fails, endpoints return structured errors. The UI
                shows an error state instead of inventing data.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-100">Deterministic simulation.</strong>{" "}
                Integer time units, explicit tie-breaking and a stable ready-queue rule make every
                algorithm reproducible and testable to exact values.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-100">Event-driven Round Robin.</strong>{" "}
                Jumping from event to event keeps the simulation fast even for large workloads while
                preserving quantum-boundary arrival order.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-100">Allocation units make fragmentation observable.</strong>{" "}
                Rounding requests up to an allocation unit gives internal fragmentation a concrete,
                inspectable meaning while keeping address math exact with integers.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-100">Database records are summaries.</strong>{" "}
                History stores inputs, summaries and full engine results so the History page and
                exports work without re-running simulations.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-100">Safe subprocess boundary.</strong>{" "}
                No shell execution, explicit executable path when configured, timeouts, input size
                caps, and a fixed engine protocol.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-slate-100">Simulator scope.</strong>{" "}
                Process management only manipulates MiniOS database rows; real OS processes are
                never started, suspended or terminated.
              </li>
            </ul>
          </DocSection>

          <DocSection id="limitations" title="Known limitations" description="Scope boundaries and honest constraints.">
            <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed">
              <li>MiniOS is a simulator and teaching/portfolio tool, not a kernel, emulator or production scheduler.</li>
              <li>Scheduling assumes a single CPU and uses abstract integer time units, not wall-clock execution.</li>
              <li>The memory lab models contiguous dynamic partitioning; it is separate from the page-replacement lab and does not simulate paging on top of memory pools.</li>
              <li>Optimal page replacement requires future knowledge and exists as a theoretical benchmark.</li>
              <li>SQLite persistence is single-backend and has no authentication or multi-user isolation. It is intended for local use and demonstrations.</li>
              <li>Resource graphs are drawn as SVG only up to 10 processes and 10 resources; larger problems show the complete edge list and cycles instead.</li>
              <li>Large reference strings are capped at 10,000 entries by the backend schema; the step table in the UI lists the first 100 steps while the slider reaches every step.</li>
              <li>The request-size cap and engine timeout are configurable through environment variables; very large workloads may need higher limits.</li>
              <li>Windows scripts and workflows are authored for Windows, but validation on a Windows machine must be reported by whoever runs it. See the README for the current status.</li>
            </ul>
          </DocSection>

          <DocSection id="troubleshooting" title="Troubleshooting" description="Common setup problems and fixes.">
            <dl className="space-y-3 text-xs leading-relaxed">
              <div>
                <dt className="font-semibold text-slate-900 dark:text-slate-100">
                  Dashboard says “C++ engine unavailable”
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-slate-400">
                  Build the engine (<code className={codeClass}>cmake --build engine/build</code>) or
                  set <code className={codeClass}>MINIOS_ENGINE_PATH</code> to the full path of the{" "}
                  <code className={codeClass}>minios-engine</code> executable (on Windows,{" "}
                  <code className={codeClass}>minios-engine.exe</code>). Restart the backend after
                  changing environment variables and confirm with <code className={codeClass}>GET /api/health</code>.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-slate-100">
                  “Cannot reach the MiniOS backend”
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-slate-400">
                  Start the FastAPI server on port 8000 (for example{" "}
                  <code className={codeClass}>uvicorn app.main:app --port 8000</code> from{" "}
                  <code className={codeClass}>backend/</code> with the virtual environment active).
                  The Next.js dev server proxies <code className={codeClass}>/api/*</code> to{" "}
                  <code className={codeClass}>BACKEND_URL</code>, which defaults to{" "}
                  <code className={codeClass}>http://127.0.0.1:8000</code>.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-slate-100">
                  Requests return 422 validation errors
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-slate-400">
                  Check the structured <code className={codeClass}>details</code> list in the error
                  response. Common causes are duplicate process IDs, burst times below 1, a quantum
                  below 1, matrix dimensions that do not match process/resource counts, or Allocation
                  exceeding Maximum in Banker&apos;s algorithm.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-slate-100">
                  Playwright cannot launch Chromium
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-slate-400">
                  Run <code className={codeClass}>npx playwright install chromium</code> in{" "}
                  <code className={codeClass}>frontend/</code>. Start the backend first; the
                  Playwright config starts the frontend dev server on port 3001 automatically.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-slate-100">
                  Process transition is rejected with 409
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-slate-400">
                  Only transitions in the lifecycle table are valid (for example, a NEW process can
                  only be admitted). The API rejects invalid operations and does not record them in
                  history. Terminated processes have no further transitions.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900 dark:text-slate-100">
                  Need more detail?
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-slate-400">
                  See the repository <code className={codeClass}>README.md</code> and the files in{" "}
                  <code className={codeClass}>docs/</code> for full setup, architecture, testing and
                  performance methodology. The FastAPI Swagger page lists request and response
                  schemas for every endpoint.
                </dd>
              </div>
            </dl>
          </DocSection>
        </div>
      </div>
    </div>
  );
}
