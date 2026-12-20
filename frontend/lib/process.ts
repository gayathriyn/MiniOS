import type { ProcessAction, ProcessState } from "@/types/api";

export const PROCESS_STATES: ProcessState[] = [
  "NEW",
  "READY",
  "RUNNING",
  "WAITING",
  "TERMINATED",
];

export const PROCESS_ACTIONS: ProcessAction[] = [
  "admit",
  "dispatch",
  "preempt",
  "block",
  "unblock",
  "terminate",
];

export const ALLOWED_ACTIONS: Record<ProcessState, ProcessAction[]> = {
  NEW: ["admit"],
  READY: ["dispatch"],
  RUNNING: ["preempt", "block", "terminate"],
  WAITING: ["unblock"],
  TERMINATED: [],
};

export const ACTION_LABELS: Record<ProcessAction, string> = {
  admit: "Admit",
  dispatch: "Dispatch",
  preempt: "Preempt",
  block: "Block",
  unblock: "Unblock",
  terminate: "Terminate",
};

export const STATE_DESCRIPTIONS: Record<ProcessState, string> = {
  NEW: "Created but not yet admitted to the ready queue.",
  READY: "Waiting for the CPU. Dispatch moves it to RUNNING.",
  RUNNING: "Using the CPU. It can be preempted, blocked or terminated.",
  WAITING: "Blocked on an event. Unblock returns it to READY.",
  TERMINATED: "Finished. No further transitions are allowed.",
};

export function isActionAllowed(state: ProcessState, action: ProcessAction): boolean {
  return ALLOWED_ACTIONS[state].includes(action);
}

export function stateBadgeTone(
  state: ProcessState,
): "info" | "success" | "warning" | "danger" | "neutral" {
  switch (state) {
    case "NEW":
      return "info";
    case "READY":
      return "warning";
    case "RUNNING":
      return "success";
    case "WAITING":
      return "danger";
    case "TERMINATED":
      return "neutral";
  }
}
