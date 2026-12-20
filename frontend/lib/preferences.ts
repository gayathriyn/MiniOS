export interface Preferences {
  defaultQuantum: number;
  defaultFrames: number;
  defaultMemorySize: number;
  defaultAllocationUnit: number;
}

export const DEFAULT_PREFERENCES: Preferences = {
  defaultQuantum: 2,
  defaultFrames: 3,
  defaultMemorySize: 1000,
  defaultAllocationUnit: 8,
};

export const PREFERENCES_KEY = "minios-preferences";
export const THEME_KEY = "minios-theme";

function positiveInteger(value: unknown, fallback: number, maximum: number): number {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= maximum
    ? value
    : fallback;
}

export function loadPreferences(): Preferences {
  if (typeof window === "undefined") {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(PREFERENCES_KEY);
    if (!raw) {
      return { ...DEFAULT_PREFERENCES };
    }
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    const defaults = DEFAULT_PREFERENCES;
    const memorySize = positiveInteger(
      parsed.defaultMemorySize,
      defaults.defaultMemorySize,
      1_000_000_000,
    );
    const allocationUnit = positiveInteger(
      parsed.defaultAllocationUnit,
      defaults.defaultAllocationUnit,
      1_000_000,
    );
    return {
      defaultQuantum: positiveInteger(parsed.defaultQuantum, defaults.defaultQuantum, 1_000_000),
      defaultFrames: positiveInteger(parsed.defaultFrames, defaults.defaultFrames, 1000),
      defaultMemorySize: memorySize,
      defaultAllocationUnit: Math.min(allocationUnit, memorySize),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(preferences: Preferences): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
}

export function resetPreferences(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.removeItem(PREFERENCES_KEY);
}
