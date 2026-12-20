#include "minios/error.hpp"
#include "minios/memory.hpp"

#include <gtest/gtest.h>

#include <functional>
#include <optional>
#include <string>
#include <vector>

namespace {

using minios::MemoryBlock;
using minios::MemoryOperationResult;
using minios::MemoryState;
using minios::ValidationError;

void expect_validation_error(const std::function<void()>& action, const std::string& code) {
    try {
        action();
        FAIL() << "Expected ValidationError with code " << code;
    } catch (const ValidationError& error) {
        EXPECT_EQ(error.code(), code);
    }
}

void expect_block(
    const MemoryState& state,
    std::size_t index,
    long long start,
    long long size,
    const std::optional<std::string>& process_id,
    long long requested_size) {
    ASSERT_LT(index, state.blocks.size());
    const auto& block = state.blocks[index];
    EXPECT_EQ(block.start, start) << "block " << index;
    EXPECT_EQ(block.size, size) << "block " << index;
    EXPECT_EQ(block.process_id, process_id) << "block " << index;
    EXPECT_EQ(block.requested_size, requested_size) << "block " << index;
}

MemoryOperationResult allocate(
    const MemoryState& state,
    const std::string& process_id,
    long long size,
    const std::string& strategy = "first_fit") {
    return minios::allocate_memory(state, process_id, size, strategy);
}

MemoryState make_fragmented_state() {
    MemoryState state = minios::init_memory(1000);
    auto result = allocate(state, "A", 400);
    EXPECT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "G1", 50);
    EXPECT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "B", 200);
    EXPECT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "G2", 50);
    EXPECT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "C", 300);
    EXPECT_TRUE(result.success);
    state = result.state;

    result = minios::release_memory(state, "A");
    EXPECT_TRUE(result.success);
    state = result.state;
    result = minios::release_memory(state, "B");
    EXPECT_TRUE(result.success);
    state = result.state;
    result = minios::release_memory(state, "C");
    EXPECT_TRUE(result.success);
    state = result.state;

    // Free blocks: [0, 400), [450, 650), [700, 1000).
    EXPECT_EQ(state.blocks.size(), 5);
    return state;
}

TEST(Memory, InitCreatesOneFreeBlockAndZeroMetrics) {
    const MemoryState state = minios::init_memory(1000);
    ASSERT_EQ(state.blocks.size(), 1);
    expect_block(state, 0, 0, 1000, std::nullopt, 0);

    const auto metrics = minios::compute_memory_metrics(state);
    EXPECT_EQ(metrics.allocated, 0);
    EXPECT_EQ(metrics.free, 1000);
    EXPECT_EQ(metrics.internal_fragmentation, 0);
    EXPECT_EQ(metrics.external_fragmentation, 0);
    EXPECT_EQ(metrics.largest_free_block, 1000);
    EXPECT_EQ(metrics.free_block_count, 1);
    EXPECT_EQ(metrics.allocated_block_count, 0);
    EXPECT_DOUBLE_EQ(metrics.utilization, 0.0);
}

TEST(Memory, FirstFitAllocatesLowestAddressAndTracksFragmentation) {
    MemoryState state = minios::init_memory(1000);
    auto result = allocate(state, "A", 200);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "B", 300);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "C", 100);
    ASSERT_TRUE(result.success);
    state = result.state;

    result = minios::release_memory(state, "B");
    ASSERT_TRUE(result.success);
    state = result.state;

    result = allocate(state, "D", 150, "first_fit");
    ASSERT_TRUE(result.success);
    state = result.state;

    ASSERT_EQ(state.blocks.size(), 5);
    expect_block(state, 0, 0, 200, "A", 200);
    expect_block(state, 1, 200, 150, "D", 150);
    expect_block(state, 2, 350, 150, std::nullopt, 0);
    expect_block(state, 3, 500, 100, "C", 100);
    expect_block(state, 4, 600, 400, std::nullopt, 0);

    EXPECT_EQ(result.allocation->start, 200);
    EXPECT_EQ(result.allocation->size, 150);
    EXPECT_EQ(result.metrics.allocated, 450);
    EXPECT_EQ(result.metrics.free, 550);
    EXPECT_EQ(result.metrics.internal_fragmentation, 0);
    EXPECT_EQ(result.metrics.external_fragmentation, 150);
    EXPECT_EQ(result.metrics.largest_free_block, 400);
    EXPECT_EQ(result.metrics.free_block_count, 2);
    EXPECT_EQ(result.metrics.allocated_block_count, 3);
    EXPECT_NEAR(result.metrics.utilization, 0.45, 1e-9);
}

TEST(Memory, BestFitChoosesSmallestSufficientFreeBlock) {
    const MemoryState state = make_fragmented_state();
    const auto result = allocate(state, "X", 150, "best_fit");
    ASSERT_TRUE(result.success);
    EXPECT_EQ(result.allocation->start, 450);
    EXPECT_EQ(result.allocation->size, 150);
    expect_block(result.state, 0, 0, 400, std::nullopt, 0);
    expect_block(result.state, 1, 400, 50, "G1", 50);
    expect_block(result.state, 2, 450, 150, "X", 150);
    expect_block(result.state, 3, 600, 50, std::nullopt, 0);
    expect_block(result.state, 4, 650, 50, "G2", 50);
    expect_block(result.state, 5, 700, 300, std::nullopt, 0);
}

TEST(Memory, WorstFitChoosesLargestSufficientFreeBlock) {
    const MemoryState state = make_fragmented_state();
    const auto result = allocate(state, "X", 150, "worst_fit");
    ASSERT_TRUE(result.success);
    EXPECT_EQ(result.allocation->start, 0);
    EXPECT_EQ(result.allocation->size, 150);
    expect_block(result.state, 0, 0, 150, "X", 150);
    expect_block(result.state, 1, 150, 250, std::nullopt, 0);
    expect_block(result.state, 2, 400, 50, "G1", 50);
    expect_block(result.state, 3, 450, 200, std::nullopt, 0);
    expect_block(result.state, 4, 650, 50, "G2", 50);
    expect_block(result.state, 5, 700, 300, std::nullopt, 0);
}

TEST(Memory, FirstFitAlsoChoosesLowestAddressInFragmentedState) {
    const MemoryState state = make_fragmented_state();
    const auto result = allocate(state, "X", 150, "first_fit");
    ASSERT_TRUE(result.success);
    EXPECT_EQ(result.allocation->start, 0);
    EXPECT_EQ(result.allocation->size, 150);
}

TEST(Memory, AllocationUnitRoundsUpAndCreatesInternalFragmentation) {
    MemoryState state = minios::init_memory(1000, 16);
    auto result = allocate(state, "A", 20);
    ASSERT_TRUE(result.success);
    state = result.state;
    EXPECT_EQ(result.allocation->start, 0);
    EXPECT_EQ(result.allocation->size, 32);
    EXPECT_EQ(result.allocation->requested_size, 20);
    EXPECT_EQ(result.metrics.internal_fragmentation, 12);
    EXPECT_EQ(result.metrics.allocated, 32);
    EXPECT_EQ(result.metrics.free, 968);

    result = allocate(state, "B", 1);
    ASSERT_TRUE(result.success);
    state = result.state;
    EXPECT_EQ(result.allocation->start, 32);
    EXPECT_EQ(result.allocation->size, 16);
    EXPECT_EQ(result.metrics.internal_fragmentation, 27);
    EXPECT_EQ(result.metrics.allocated, 48);
    EXPECT_EQ(result.metrics.free, 952);
    expect_block(state, 0, 0, 32, "A", 20);
    expect_block(state, 1, 32, 16, "B", 1);
    expect_block(state, 2, 48, 952, std::nullopt, 0);
}

TEST(Memory, ReleaseCoalescesAdjacentFreeBlocksAndTracksExternalFragmentation) {
    MemoryState state = minios::init_memory(300);
    auto result = allocate(state, "A", 100);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "B", 100);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "C", 100);
    ASSERT_TRUE(result.success);
    state = result.state;

    result = minios::release_memory(state, "A");
    ASSERT_TRUE(result.success);
    state = result.state;
    result = minios::release_memory(state, "C");
    ASSERT_TRUE(result.success);
    state = result.state;

    EXPECT_EQ(result.released_size, 100);
    EXPECT_EQ(result.metrics.free, 200);
    EXPECT_EQ(result.metrics.largest_free_block, 100);
    EXPECT_EQ(result.metrics.external_fragmentation, 100);
    EXPECT_EQ(result.metrics.free_block_count, 2);
    expect_block(state, 0, 0, 100, std::nullopt, 0);
    expect_block(state, 1, 100, 100, "B", 100);
    expect_block(state, 2, 200, 100, std::nullopt, 0);

    result = minios::release_memory(state, "B");
    ASSERT_TRUE(result.success);
    state = result.state;
    ASSERT_EQ(state.blocks.size(), 1);
    expect_block(state, 0, 0, 300, std::nullopt, 0);
    EXPECT_EQ(result.metrics.free, 300);
    EXPECT_EQ(result.metrics.largest_free_block, 300);
    EXPECT_EQ(result.metrics.external_fragmentation, 0);
    EXPECT_EQ(result.metrics.free_block_count, 1);
    EXPECT_EQ(result.metrics.allocated, 0);
}

TEST(Memory, AllocationFailsWhenNoContiguousBlockIsLargeEnough) {
    MemoryState state = minios::init_memory(300);
    auto result = allocate(state, "A", 100);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "B", 100);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "C", 100);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = minios::release_memory(state, "A");
    ASSERT_TRUE(result.success);
    state = result.state;
    result = minios::release_memory(state, "C");
    ASSERT_TRUE(result.success);
    state = result.state;

    const auto before = state;
    result = allocate(state, "D", 150);
    EXPECT_FALSE(result.success);
    EXPECT_EQ(result.error_code, "no_contiguous_block");
    EXPECT_FALSE(result.allocation.has_value());
    EXPECT_EQ(result.state.blocks.size(), before.blocks.size());
    EXPECT_EQ(result.metrics.free, 200);
    EXPECT_EQ(result.metrics.largest_free_block, 100);
    EXPECT_EQ(result.metrics.external_fragmentation, 100);
    for (std::size_t i = 0; i < before.blocks.size(); ++i) {
        EXPECT_EQ(result.state.blocks[i].start, before.blocks[i].start);
        EXPECT_EQ(result.state.blocks[i].size, before.blocks[i].size);
        EXPECT_EQ(result.state.blocks[i].process_id, before.blocks[i].process_id);
    }
}

TEST(Memory, AllocationFailsWhenRequestExceedsTotalMemory) {
    const MemoryState state = minios::init_memory(100);
    const auto result = allocate(state, "A", 101);
    EXPECT_FALSE(result.success);
    EXPECT_EQ(result.error_code, "no_contiguous_block");
    EXPECT_EQ(result.state.blocks.size(), 1);
    EXPECT_EQ(result.metrics.free, 100);
}

TEST(Memory, ReleaseUnknownProcessFailsWithoutChangingState) {
    const MemoryState state = minios::init_memory(100);
    const auto result = minios::release_memory(state, "ghost");
    EXPECT_FALSE(result.success);
    EXPECT_EQ(result.error_code, "process_not_found");
    EXPECT_EQ(result.released_size, 0);
    EXPECT_EQ(result.state.blocks.size(), 1);
    EXPECT_EQ(result.metrics.free, 100);
}

TEST(Memory, ReleaseFreesEveryBlockOwnedByTheProcess) {
    MemoryState state = minios::init_memory(300);
    auto result = allocate(state, "A", 50);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "A", 50);
    ASSERT_TRUE(result.success);
    state = result.state;
    result = allocate(state, "B", 100);
    ASSERT_TRUE(result.success);
    state = result.state;

    result = minios::release_memory(state, "A");
    ASSERT_TRUE(result.success);
    state = result.state;
    EXPECT_EQ(result.released_size, 100);
    ASSERT_EQ(state.blocks.size(), 3);
    expect_block(state, 0, 0, 100, std::nullopt, 0);
    expect_block(state, 1, 100, 100, "B", 100);
    expect_block(state, 2, 200, 100, std::nullopt, 0);
    EXPECT_EQ(result.metrics.allocated, 100);
    EXPECT_EQ(result.metrics.free, 200);
    EXPECT_EQ(result.metrics.external_fragmentation, 100);
}

TEST(Memory, SnapshotReturnsCurrentStateAndMetrics) {
    MemoryState state = minios::init_memory(200);
    auto result = allocate(state, "A", 50);
    ASSERT_TRUE(result.success);
    state = result.state;

    const auto snapshot = minios::snapshot_memory(state);
    EXPECT_TRUE(snapshot.success);
    EXPECT_EQ(snapshot.state.blocks.size(), state.blocks.size());
    EXPECT_EQ(snapshot.metrics.allocated, 50);
    EXPECT_EQ(snapshot.metrics.free, 150);
    EXPECT_FALSE(snapshot.allocation.has_value());
}

TEST(Memory, RejectsInvalidInputsAndStates) {
    expect_validation_error([]() { minios::init_memory(0); }, "invalid_memory_size");
    expect_validation_error([]() { minios::init_memory(100, 0); }, "invalid_allocation_unit");
    expect_validation_error([]() { minios::init_memory(100, 101); }, "invalid_allocation_unit");

    const MemoryState state = minios::init_memory(100);
    expect_validation_error([&]() { allocate(state, "A", 0); }, "invalid_allocation_size");
    expect_validation_error([&]() { allocate(state, "", 10); }, "invalid_process_id");
    expect_validation_error([&]() { allocate(state, "A", 10, "random_fit"); }, "unknown_strategy");
    expect_validation_error([&]() { minios::release_memory(state, ""); }, "invalid_process_id");

    MemoryState gap = state;
    gap.blocks[0].size = 90;
    expect_validation_error([&]() { minios::compute_memory_metrics(gap); }, "invalid_memory_state");

    MemoryState bad_free = state;
    bad_free.blocks[0].requested_size = 10;
    expect_validation_error(
        [&]() { minios::compute_memory_metrics(bad_free); }, "invalid_memory_state");

    MemoryState bad_allocated = state;
    bad_allocated.blocks[0].process_id = "A";
    bad_allocated.blocks[0].requested_size = 101;
    expect_validation_error(
        [&]() { minios::compute_memory_metrics(bad_allocated); }, "invalid_memory_state");
}

TEST(Memory, LargeWorkloadMaintainsAccountingInvariants) {
    MemoryState state = minios::init_memory(1'000'000, 8);
    int successful_allocations = 0;
    for (int i = 0; i < 300; ++i) {
        const long long size = 100 + (i * 37) % 900;
        const std::string process_id = "P" + std::to_string(i);
        const std::string strategy =
            i % 3 == 0 ? "first_fit" : (i % 3 == 1 ? "best_fit" : "worst_fit");
        const auto result = allocate(state, process_id, size, strategy);
        if (result.success) {
            ++successful_allocations;
            state = result.state;
        }
    }
    EXPECT_GT(successful_allocations, 100);

    for (int i = 0; i < 300; i += 2) {
        const auto result = minios::release_memory(state, "P" + std::to_string(i));
        if (result.success) {
            state = result.state;
        }
    }

    for (int i = 300; i < 450; ++i) {
        const auto result = allocate(state, "P" + std::to_string(i), 200 + (i % 5) * 50);
        if (result.success) {
            state = result.state;
        }
    }

    const auto metrics = minios::compute_memory_metrics(state);
    EXPECT_EQ(metrics.allocated + metrics.free, state.total_size);
    EXPECT_GE(metrics.internal_fragmentation, 0);
    EXPECT_GE(metrics.external_fragmentation, 0);
    EXPECT_LE(metrics.external_fragmentation, metrics.free);
    EXPECT_GE(metrics.utilization, 0.0);
    EXPECT_LE(metrics.utilization, 1.0);

    long long cursor = 0;
    for (const auto& block : state.blocks) {
        EXPECT_EQ(block.start, cursor);
        EXPECT_GT(block.size, 0);
        cursor += block.size;
    }
    EXPECT_EQ(cursor, state.total_size);
}

}  // namespace
