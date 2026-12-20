#pragma once

#include <optional>
#include <string>
#include <vector>

namespace minios {

struct MemoryBlock {
    long long start = 0;
    long long size = 0;
    std::optional<std::string> process_id;  // nullopt means the block is free.
    long long requested_size = 0;           // Requested bytes; 0 for free blocks.
};

struct MemoryState {
    long long total_size = 0;
    long long allocation_unit = 1;
    std::vector<MemoryBlock> blocks;
};

struct MemoryMetrics {
    long long allocated = 0;
    long long free = 0;
    long long internal_fragmentation = 0;
    long long external_fragmentation = 0;
    long long largest_free_block = 0;
    int free_block_count = 0;
    int allocated_block_count = 0;
    double utilization = 0.0;  // Fraction in [0, 1].
};

struct MemoryOperationResult {
    bool success = false;
    std::string error_code;
    std::string message;
    MemoryState state;
    MemoryMetrics metrics;
    std::optional<MemoryBlock> allocation;
    long long released_size = 0;
};

/// Creates a single free block that covers the whole memory pool.
[[nodiscard]] MemoryState init_memory(long long total_size, long long allocation_unit = 1);

/// Validates that blocks are sorted, contiguous, cover the pool and have
/// consistent ownership metadata. Throws ValidationError on failure.
void validate_memory_state(const MemoryState& state);

[[nodiscard]] MemoryMetrics compute_memory_metrics(const MemoryState& state);

/// Allocates one contiguous block using first fit, best fit or worst fit.
/// The allocated size is rounded up to the pool's allocation unit, which is
/// what makes internal fragmentation observable.
[[nodiscard]] MemoryOperationResult allocate_memory(
    const MemoryState& state,
    const std::string& process_id,
    long long size,
    const std::string& strategy);

/// Releases every block owned by process_id and coalesces adjacent free blocks.
[[nodiscard]] MemoryOperationResult release_memory(
    const MemoryState& state,
    const std::string& process_id);

[[nodiscard]] MemoryOperationResult snapshot_memory(const MemoryState& state);

}  // namespace minios
