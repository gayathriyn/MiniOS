import type {
  AlgorithmInfo,
  AllocationStrategy,
  ApiErrorEnvelope,
  BankersResponse,
  DashboardResponse,
  DeadlockDetectionResponse,
  HealthResponse,
  MemoryAllocateRequest,
  MemoryOperationResponse,
  MemoryPool,
  MemoryPoolCreateRequest,
  MemoryStrategyInfo,
  ProcessAction,
  ProcessDetail,
  ProcessInput,
  ProcessMutationResponse,
  ProcessSummary,
  ScheduleComparisonResponse,
  ScheduleRunResponse,
  SchedulingAlgorithm,
  SimulationDetail,
  SimulationListResponse,
  VirtualMemoryAlgorithm,
  VirtualMemoryAlgorithmInfo,
  VirtualMemoryRunResponse,
} from "@/types/api";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Cannot reach the MiniOS backend. Check that the API server is running.",
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const envelope = payload as ApiErrorEnvelope | null;
    const error = envelope?.error;
    throw new ApiError(
      response.status,
      error?.code ?? "http_error",
      error?.message ?? `Request failed with status ${response.status}.`,
      error?.details,
    );
  }

  if (payload === null) {
    throw new ApiError(
      response.status,
      "invalid_response",
      "The backend returned an empty or invalid JSON response.",
    );
  }
  return payload as T;
}

function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: "POST", body: JSON.stringify(body) });
}

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),
  dashboard: () => request<DashboardResponse>("/api/dashboard"),

  listSchedulingAlgorithms: () => request<AlgorithmInfo[]>("/api/scheduling/algorithms"),
  runSchedule: (payload: {
    algorithm: SchedulingAlgorithm;
    quantum: number;
    processes: ProcessInput[];
  }) => post<ScheduleRunResponse>("/api/scheduling/run", payload),
  compareSchedules: (payload: {
    algorithms: SchedulingAlgorithm[];
    quantum: number;
    processes: ProcessInput[];
  }) => post<ScheduleComparisonResponse>("/api/scheduling/compare", payload),

  listMemoryStrategies: () => request<MemoryStrategyInfo[]>("/api/memory/strategies"),
  listMemoryPools: () => request<MemoryPool[]>("/api/memory/pools"),
  createMemoryPool: (payload: MemoryPoolCreateRequest) =>
    post<MemoryPool>("/api/memory/pools", payload),
  getMemoryPool: (poolId: string) =>
    request<MemoryPool>(`/api/memory/pools/${encodeURIComponent(poolId)}`),
  allocateMemory: (poolId: string, payload: MemoryAllocateRequest) =>
    post<MemoryOperationResponse>(
      `/api/memory/pools/${encodeURIComponent(poolId)}/allocate`,
      payload,
    ),
  releaseMemory: (poolId: string, processId: string) =>
    post<MemoryOperationResponse>(
      `/api/memory/pools/${encodeURIComponent(poolId)}/release`,
      { process_id: processId },
    ),

  listVirtualMemoryAlgorithms: () =>
    request<VirtualMemoryAlgorithmInfo[]>("/api/virtual-memory/algorithms"),
  runVirtualMemory: (payload: {
    algorithm: VirtualMemoryAlgorithm;
    frames: number;
    references: number[];
  }) => post<VirtualMemoryRunResponse>("/api/virtual-memory/run", payload),

  listProcesses: () => request<ProcessSummary[]>("/api/processes"),
  createProcess: (payload: { name: string; priority: number }) =>
    post<ProcessMutationResponse>("/api/processes", payload),
  getProcess: (processId: string) =>
    request<ProcessDetail>(`/api/processes/${encodeURIComponent(processId)}`),
  transitionProcess: (processId: string, action: ProcessAction) =>
    post<ProcessMutationResponse>(
      `/api/processes/${encodeURIComponent(processId)}/transition`,
      { action },
    ),

  detectDeadlock: (payload: {
    processes: string[];
    resources: string[];
    allocation: number[][];
    request: number[][];
    available: number[];
  }) => post<DeadlockDetectionResponse>("/api/deadlock/detect", payload),
  runBankers: (payload: {
    processes: string[];
    resources: string[];
    allocation: number[][];
    maximum: number[][];
    available: number[];
  }) => post<BankersResponse>("/api/deadlock/bankers", payload),

  listSimulations: (params: {
    kind?: string;
    limit?: number;
    offset?: number;
  } = {}) =>
    request<SimulationListResponse>(
      `/api/simulations${buildQuery({
        kind: params.kind,
        limit: params.limit,
        offset: params.offset,
      })}`,
    ),
  getSimulation: (simulationId: string) =>
    request<SimulationDetail>(`/api/simulations/${encodeURIComponent(simulationId)}`),

  exportSimulationUrl: (simulationId: string, format: "json" | "csv") =>
    `${API_BASE}/api/simulations/${encodeURIComponent(simulationId)}/export?format=${format}`,
  exportHistoryUrl: (format: "json" | "csv", kind?: string) =>
    `${API_BASE}/api/simulations/export${buildQuery({ format, kind })}`,
};

export function getApiError(error: unknown): { code: string; message: string; status: number } {
  if (error instanceof ApiError) {
    return { code: error.code, message: error.message, status: error.status };
  }
  if (error instanceof Error) {
    return { code: "client_error", message: error.message, status: 0 };
  }
  return { code: "unknown_error", message: "An unexpected error occurred.", status: 0 };
}

export const API_BASE_URL = API_BASE;
export const API_DOCS_URL =
  process.env.NEXT_PUBLIC_API_DOCS_URL ?? "http://127.0.0.1:8000/docs";

export type { AllocationStrategy };
