import type { VirtualMemoryAlgorithm } from "@/types/api";

export const VIRTUAL_MEMORY_ALGORITHMS: VirtualMemoryAlgorithm[] = [
  "fifo",
  "lru",
  "optimal",
];

export const VIRTUAL_MEMORY_LABELS: Record<VirtualMemoryAlgorithm, string> = {
  fifo: "FIFO",
  lru: "LRU",
  optimal: "Optimal",
};

export const EXAMPLE_REFERENCES = [
  7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1,
];

export const EXAMPLE_REFERENCE_STRING = EXAMPLE_REFERENCES.join(", ");

export interface ParsedReferences {
  references: number[];
  error: string | null;
}

export function parseReferences(input: string): ParsedReferences {
  const tokens = input
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return { references: [], error: "Enter at least one page number." };
  }
  if (tokens.length > 10_000) {
    return { references: [], error: "At most 10,000 page references are allowed." };
  }

  const references: number[] = [];
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      return {
        references: [],
        error: `"${token}" is not a non-negative integer page number.`,
      };
    }
    const page = Number(token);
    if (!Number.isSafeInteger(page) || page > 1_000_000_000_000) {
      return { references: [], error: `"${token}" is outside the supported page range.` };
    }
    references.push(page);
  }
  return { references, error: null };
}

export function validateFrameCount(frames: number): string | null {
  if (!Number.isInteger(frames) || frames < 1) {
    return "Frame count must be an integer of 1 or more.";
  }
  if (frames > 1000) {
    return "Frame count must be 1000 or fewer.";
  }
  return null;
}
