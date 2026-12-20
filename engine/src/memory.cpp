#include "minios/memory.hpp"

#include "minios/error.hpp"

#include <algorithm>
#include <limits>
#include <string>

namespace minios {
namespace {

constexpr long long kMaxMemorySize = 1'000'000'000'000LL;
constexpr long long kMaxAllocationUnit = 1'000'000LL;

void validate_block_metadata(const MemoryBlock& block) {
    if (block.process_id.has_value()) {
        if (block.process_id->empty() || block.process_id->size() > 64) {
            throw ValidationError(
                "invalid_memory_state",
                "Allocated blocks must have a process id between 1 and 64 characters.");
        }
        if (block.requested_size <= 0 || block.requested_size > block.size) {
            throw ValidationError(
                "invalid_memory_state",
                "Allocated blocks must have 0 < requested_size <= size.");
        }
    } else if (block.requested_size != 0) {
        throw ValidationError(
            "invalid_memory_state",
            "Free blocks must have requested_size equal to 0.");
    }
}

}  // namespace

MemoryState init_memory(long long total_size, long long allocation_unit) {
    if (total_size <= 0 || total_size > kMaxMemorySize) {
        throw ValidationError(
            "invalid_memory_size",
            "Memory size must be between 1 and 1000000000000 bytes.");
    }
    if (allocation_unit <= 0 || allocation_unit > kMaxAllocationUnit ||
        allocation_unit > total_size) {
        throw ValidationError(
            "invalid_allocation_unit",
            "Allocation unit must be between 1 and min(1000000, memory size).");
    }

    MemoryState state;
    state.total_size = total_size;
    state.allocation_unit = allocation_unit;
    state.blocks.push_back(MemoryBlock{0, total_size, std::nullopt, 0});
    validate_memory_state(state);
    return state;
}

void validate_memory_state(const MemoryState& state) {
    if (state.total_size <= 0 || state.total_size > kMaxMemorySize) {
        throw ValidationError(
            "invalid_memory_state",
            "Memory size must be between 1 and 1000000000000 bytes.");
    }
    if (state.allocation_unit <= 0 || state.allocation_unit > kMaxAllocationUnit ||
        state.allocation_unit > state.total_size) {
        throw ValidationError(
            "invalid_memory_state",
            "Allocation unit must be between 1 and min(1000000, memory size).");
    }
    if (state.blocks.empty()) {
        throw ValidationError("invalid_memory_state", "Memory state must contain at least one block.");
    }

    long long expected_start = 0;
    for (const auto& block : state.blocks) {
        if (block.size <= 0) {
            throw ValidationError("invalid_memory_state", "Every memory block must have positive size.");
        }
        if (block.start != expected_start) {
            throw ValidationError(
                "invalid_memory_state",
                "Memory blocks must be sorted, contiguous and non-overlapping.");
        }
        if (block.start > state.total_size || block.size > state.total_size - block.start) {
            throw ValidationError("invalid_memory_state", "Memory blocks exceed the pool size.");
        }
        validate_block_metadata(block);
        expected_start += block.size;
    }
    if (expected_start != state.total_size) {
        throw ValidationError(
            "invalid_memory_state",
            "Memory blocks must cover the whole pool without gaps.");
    }
}

MemoryMetrics compute_memory_metrics(const MemoryState& state) {
    validate_memory_state(state);

    MemoryMetrics metrics;
    for (const auto& block : state.blocks) {
        if (block.process_id.has_value()) {
            metrics.allocated += block.size;
            metrics.internal_fragmentation += block.size - block.requested_size;
            ++metrics.allocated_block_count;
        } else {
            metrics.free += block.size;
            metrics.largest_free_block = std::max(metrics.largest_free_block, block.size);
            ++metrics.free_block_count;
        }
    }
    metrics.external_fragmentation = metrics.free - metrics.largest_free_block;
    if (state.total_size > 0) {
        metrics.utilization =
            static_cast<double>(metrics.allocated) / static_cast<double>(state.total_size);
    }
    return metrics;
}

MemoryOperationResult allocate_memory(
    const MemoryState& state,
    const std::string& process_id,
    long long size,
    const std::string& strategy) {
    validate_memory_state(state);
    if (process_id.empty() || process_id.size() > 64) {
        throw ValidationError(
            "invalid_process_id",
            "Process id must be between 1 and 64 characters.");
    }
    if (size <= 0 || size > kMaxMemorySize) {
        throw ValidationError(
            "invalid_allocation_size",
            "Allocation size must be between 1 and 1000000000000 bytes.");
    }
    if (strategy != "first_fit" && strategy != "best_fit" && strategy != "worst_fit") {
        throw ValidationError(
            "unknown_strategy",
            "Unknown allocation strategy: " + strategy +
                ". Expected first_fit, best_fit or worst_fit.");
    }

    const long long unit = state.allocation_unit;
    const long long needed = ((size + unit - 1) / unit) * unit;

    int chosen = -1;
    for (int i = 0; i < static_cast<int>(state.blocks.size()); ++i) {
        const auto& block = state.blocks[static_cast<std::size_t>(i)];
        if (block.process_id.has_value() || block.size < needed) {
            continue;
        }
        if (chosen == -1) {
            chosen = i;
            if (strategy == "first_fit") {
                break;
            }
            continue;
        }
        const auto& current = state.blocks[static_cast<std::size_t>(chosen)];
        if (strategy == "best_fit" && block.size < current.size) {
            chosen = i;
        } else if (strategy == "worst_fit" && block.size > current.size) {
            chosen = i;
        }
    }

    MemoryOperationResult result;
    result.state = state;
    result.metrics = compute_memory_metrics(state);
    result.released_size = 0;

    if (chosen == -1) {
        result.success = false;
        result.error_code = "no_contiguous_block";
        result.message = "No free block can satisfy " + std::to_string(needed) +
                         " bytes (requested " + std::to_string(size) + ").";
        return result;
    }

    MemoryState next = state;
    const MemoryBlock original = next.blocks[static_cast<std::size_t>(chosen)];
    MemoryBlock allocated;
    allocated.start = original.start;
    allocated.size = needed;
    allocated.process_id = process_id;
    allocated.requested_size = size;
    next.blocks[static_cast<std::size_t>(chosen)] = allocated;

    if (original.size > needed) {
        MemoryBlock remainder;
        remainder.start = original.start + needed;
        remainder.size = original.size - needed;
        remainder.process_id = std::nullopt;
        remainder.requested_size = 0;
        next.blocks.insert(
            next.blocks.begin() + static_cast<std::ptrdiff_t>(chosen) + 1, remainder);
    }

    validate_memory_state(next);
    result.success = true;
    result.message = "Allocated " + std::to_string(needed) + " bytes at offset " +
                     std::to_string(allocated.start) + " for process " + process_id + ".";
    result.state = std::move(next);
    result.metrics = compute_memory_metrics(result.state);
    result.allocation = allocated;
    return result;
}

MemoryOperationResult release_memory(
    const MemoryState& state,
    const std::string& process_id) {
    validate_memory_state(state);
    if (process_id.empty() || process_id.size() > 64) {
        throw ValidationError(
            "invalid_process_id",
            "Process id must be between 1 and 64 characters.");
    }

    MemoryOperationResult result;
    result.state = state;
    result.metrics = compute_memory_metrics(state);
    result.released_size = 0;

    bool found = false;
    MemoryState next = state;
    for (auto& block : next.blocks) {
        if (block.process_id.has_value() && *block.process_id == process_id) {
            found = true;
            result.released_size += block.size;
            block.process_id = std::nullopt;
            block.requested_size = 0;
        }
    }

    if (!found) {
        result.success = false;
        result.error_code = "process_not_found";
        result.message = "No allocated blocks belong to process " + process_id + ".";
        result.released_size = 0;
        return result;
    }

    std::vector<MemoryBlock> merged;
    merged.reserve(next.blocks.size());
    for (const auto& block : next.blocks) {
        if (!block.process_id.has_value() && !merged.empty() &&
            !merged.back().process_id.has_value() &&
            merged.back().start + merged.back().size == block.start) {
            merged.back().size += block.size;
        } else {
            merged.push_back(block);
        }
    }
    next.blocks = std::move(merged);

    validate_memory_state(next);
    result.success = true;
    result.message = "Released " + std::to_string(result.released_size) +
                     " bytes owned by process " + process_id + ".";
    result.state = std::move(next);
    result.metrics = compute_memory_metrics(result.state);
    return result;
}

MemoryOperationResult snapshot_memory(const MemoryState& state) {
    validate_memory_state(state);
    MemoryOperationResult result;
    result.success = true;
    result.message = "Memory snapshot.";
    result.state = state;
    result.metrics = compute_memory_metrics(state);
    result.released_size = 0;
    return result;
}

}  // namespace minios
