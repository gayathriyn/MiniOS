export type SimulationTone = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

export const SIMULATION_KIND_LABELS: Record<string, string> = {
  schedule: "CPU schedule",
  schedule_compare: "Algorithm comparison",
  memory_allocate: "Memory allocation",
  memory_release: "Memory release",
  virtual_memory: "Page replacement",
  process_create: "Process creation",
  process_transition: "Process transition",
  deadlock_detect: "Deadlock detection",
  bankers: "Banker's safety check",
};

export const SIMULATION_KINDS = [
  "schedule",
  "schedule_compare",
  "memory_allocate",
  "memory_release",
  "virtual_memory",
  "process_create",
  "process_transition",
  "deadlock_detect",
  "bankers",
] as const;

export function simulationKindLabel(kind: string): string {
  if (SIMULATION_KIND_LABELS[kind]) {
    return SIMULATION_KIND_LABELS[kind];
  }
  const words = kind.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Simulation";
}

export function simulationKindTone(kind: string): SimulationTone {
  switch (kind) {
    case "schedule":
      return "info";
    case "schedule_compare":
      return "accent";
    case "memory_allocate":
      return "success";
    case "memory_release":
      return "neutral";
    case "virtual_memory":
      return "warning";
    case "process_create":
      return "info";
    case "process_transition":
      return "neutral";
    case "deadlock_detect":
      return "danger";
    case "bankers":
      return "success";
    default:
      return "neutral";
  }
}
