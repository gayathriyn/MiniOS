export type SchedulingAlgorithm =
  | "fcfs"
  | "sjf"
  | "srtf"
  | "round_robin"
  | "priority_non_preemptive"
  | "priority_preemptive";

export interface ProcessInput {
  id: string;
  arrival_time: number;
  burst_time: number;
  priority: number;
}

export interface ProcessResult {
  id: string;
  arrival_time: number;
  burst_time: number;
  priority: number;
  remaining_time: number;
  completion_time: number;
  waiting_time: number;
  turnaround_time: number;
  response_time: number;
}

export interface GanttSegment {
  process_id: string | null;
  start: number;
  end: number;
}

export interface ScheduleMetrics {
  average_waiting_time: number;
  average_turnaround_time: number;
  average_response_time: number;
  cpu_utilization: number;
  throughput: number;
  context_switches: number;
  total_time: number;
  busy_time: number;
  idle_time: number;
}

export interface ScheduleResult {
  algorithm: string;
  quantum: number;
  processes: ProcessResult[];
  gantt: GanttSegment[];
  metrics: ScheduleMetrics;
}

export interface ScheduleRunResponse {
  simulation_id: string;
  created_at: string;
  duration_ms: number;
  result: ScheduleResult;
}

export interface ScheduleComparisonResponse {
  simulation_id: string;
  created_at: string;
  duration_ms: number;
  results: ScheduleResult[];
}

export interface AlgorithmInfo {
  id: SchedulingAlgorithm;
  name: string;
  preemptive: boolean;
  description: string;
  time_complexity: string;
  tie_breaking: string;
}

export type AllocationStrategy = "first_fit" | "best_fit" | "worst_fit";

export interface MemoryBlock {
  start: number;
  size: number;
  process_id: string | null;
  requested_size: number;
}

export interface MemoryState {
  total_size: number;
  allocation_unit: number;
  blocks: MemoryBlock[];
}

export interface MemoryMetrics {
  allocated: number;
  free: number;
  internal_fragmentation: number;
  external_fragmentation: number;
  largest_free_block: number;
  free_block_count: number;
  allocated_block_count: number;
  utilization: number;
}

export interface MemoryOperationResult {
  success: boolean;
  error_code: string;
  message: string;
  state: MemoryState;
  metrics: MemoryMetrics;
  allocation: MemoryBlock | null;
  released_size: number;
}

export interface MemoryPool {
  id: string;
  name: string;
  total_size: number;
  allocation_unit: number;
  blocks: MemoryBlock[];
  metrics: MemoryMetrics;
  created_at: string;
  updated_at: string;
}

export interface MemoryOperationResponse {
  simulation_id: string;
  pool_id: string;
  created_at: string;
  duration_ms: number;
  result: MemoryOperationResult;
}

export interface MemoryStrategyInfo {
  id: AllocationStrategy;
  name: string;
  description: string;
  tradeoff: string;
}

export interface MemoryPoolCreateRequest {
  name: string;
  total_size: number;
  allocation_unit: number;
}

export interface MemoryAllocateRequest {
  process_id: string;
  size: number;
  strategy: AllocationStrategy;
}

export type VirtualMemoryAlgorithm = "fifo" | "lru" | "optimal";

export interface VirtualMemoryStep {
  step: number;
  page: number;
  hit: boolean;
  fault: boolean;
  replaced_page: number | null;
  frame_index: number;
  frames_before: Array<number | null>;
  frames_after: Array<number | null>;
}

export interface VirtualMemoryResult {
  algorithm: string;
  frames: number;
  references: number[];
  steps: VirtualMemoryStep[];
  hits: number;
  faults: number;
  hit_ratio: number;
  fault_ratio: number;
}

export interface VirtualMemoryRunResponse {
  simulation_id: string;
  created_at: string;
  duration_ms: number;
  result: VirtualMemoryResult;
}

export interface VirtualMemoryAlgorithmInfo {
  id: VirtualMemoryAlgorithm;
  name: string;
  description: string;
  time_complexity: string;
  characteristics: string;
}

export type ProcessState = "NEW" | "READY" | "RUNNING" | "WAITING" | "TERMINATED";
export type ProcessAction = "admit" | "dispatch" | "preempt" | "block" | "unblock" | "terminate";

export interface ProcessEvent {
  id: number;
  action: string;
  from_state: string;
  to_state: string;
  timestamp: string;
  note: string;
}

export interface ProcessSummary {
  id: string;
  name: string;
  state: ProcessState;
  priority: number;
  created_at: string;
  updated_at: string;
}

export interface ProcessDetail extends ProcessSummary {
  events: ProcessEvent[];
}

export interface ProcessMutationResponse {
  simulation_id: string;
  created_at: string;
  duration_ms: number;
  process: ProcessDetail;
}

export interface DeadlockGraphEdge {
  from: string;
  to: string;
  type: "allocation" | "request";
  units: number;
}

export interface DetectionStep {
  step: number;
  process: string;
  work_before: number[];
  work_after: number[];
  request: number[];
  allocation: number[];
}

export interface DeadlockDetectionResult {
  deadlocked: boolean;
  deadlocked_processes: string[];
  completed_sequence: string[];
  work_trace: DetectionStep[];
  graph_edges: DeadlockGraphEdge[];
  cycles: string[][];
  explanation: string;
}

export interface DeadlockDetectionResponse {
  simulation_id: string;
  created_at: string;
  duration_ms: number;
  result: DeadlockDetectionResult;
}

export interface BankerStep {
  step: number;
  process: string;
  work_before: number[];
  work_after: number[];
  need: number[];
}

export interface BankersResult {
  safe: boolean;
  safe_sequence: string[];
  need: number[][];
  work_trace: BankerStep[];
  unfinished_processes: string[];
  explanation: string;
}

export interface BankersResponse {
  simulation_id: string;
  created_at: string;
  duration_ms: number;
  result: BankersResult;
}

export interface SimulationSummary {
  id: string;
  kind: string;
  title: string;
  summary: Record<string, unknown>;
  duration_ms: number;
  engine_version: string | null;
  created_at: string;
}

export interface SimulationDetail extends SimulationSummary {
  input: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface SimulationListResponse {
  items: SimulationSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface DashboardMemoryPoolSummary {
  id: string;
  name: string;
  total_size: number;
  allocation_unit: number;
  allocated: number;
  free: number;
  internal_fragmentation: number;
  external_fragmentation: number;
  largest_free_block: number;
  free_block_count: number;
  allocated_block_count: number;
  utilization: number;
}

export interface DashboardResponse {
  total_simulations: number;
  simulations_by_kind: Record<string, number>;
  recent_simulations: SimulationSummary[];
  scheduling: {
    runs: number;
    comparisons: number;
    total_processes: number;
    average_waiting_time: number;
    average_turnaround_time: number;
    average_response_time: number;
    average_cpu_utilization: number;
    average_context_switches: number;
    algorithm_runs: Record<string, number>;
  };
  memory: {
    pools: number;
    pool_summaries: DashboardMemoryPoolSummary[];
    total_memory: number;
    allocated_memory: number;
    free_memory: number;
    internal_fragmentation: number;
    external_fragmentation: number;
    allocation_attempts: number;
    allocation_failures: number;
    releases: number;
    release_failures: number;
  };
  virtual_memory: {
    runs: number;
    total_references: number;
    total_hits: number;
    total_faults: number;
    overall_hit_ratio: number;
    overall_fault_ratio: number;
    average_hit_ratio: number;
    average_fault_ratio: number;
    algorithm_runs: Record<string, number>;
  };
  processes: {
    total: number;
    by_state: Record<ProcessState, number>;
  };
  deadlock: {
    detection_runs: number;
    deadlocks_found: number;
    bankers_runs: number;
    safe_states: number;
    unsafe_states: number;
  };
  engine: {
    available: boolean;
    version: string | null;
    protocol_version: number | null;
    error?: { code: string; message: string };
  };
  generated_at: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  database: { ok: boolean };
  engine: {
    available: boolean;
    version: string | null;
    protocol_version: number | null;
    commands?: string[];
    error?: { code: string; message: string };
  };
  time: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
