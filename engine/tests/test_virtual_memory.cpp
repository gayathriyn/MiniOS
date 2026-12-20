#include "minios/error.hpp"
#include "minios/virtual_memory.hpp"

#include <gtest/gtest.h>

#include <functional>
#include <optional>
#include <string>
#include <vector>

namespace {

using minios::ValidationError;
using minios::VirtualMemoryResult;

void expect_validation_error(const std::function<void()>& action, const std::string& code) {
    try {
        action();
        FAIL() << "Expected ValidationError with code " << code;
    } catch (const ValidationError& error) {
        EXPECT_EQ(error.code(), code);
    }
}

const std::vector<long long> kClassicReferences = {
    7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1};

TEST(VirtualMemoryFifo, ClassicReferenceString) {
    const auto result = minios::simulate_virtual_memory("fifo", 3, kClassicReferences);
    EXPECT_EQ(result.algorithm, "fifo");
    EXPECT_EQ(result.frames, 3);
    EXPECT_EQ(result.references.size(), 20);
    EXPECT_EQ(result.steps.size(), 20);
    EXPECT_EQ(result.faults, 15);
    EXPECT_EQ(result.hits, 5);
    EXPECT_NEAR(result.hit_ratio, 5.0 / 20.0, 1e-9);
    EXPECT_NEAR(result.fault_ratio, 15.0 / 20.0, 1e-9);

    // Step 1: page 7 fills frame 0.
    EXPECT_EQ(result.steps[0].step, 1);
    EXPECT_TRUE(result.steps[0].fault);
    EXPECT_FALSE(result.steps[0].hit);
    EXPECT_EQ(result.steps[0].frame_index, 0);
    EXPECT_FALSE(result.steps[0].replaced_page.has_value());
    EXPECT_EQ(result.steps[0].frames_after[0], 7);
    EXPECT_FALSE(result.steps[0].frames_after[1].has_value());

    // Step 4: page 2 arrives, FIFO evicts page 7 from frame 0.
    EXPECT_TRUE(result.steps[3].fault);
    EXPECT_EQ(result.steps[3].replaced_page, 7);
    EXPECT_EQ(result.steps[3].frame_index, 0);
    EXPECT_EQ(result.steps[3].frames_after[0], 2);
    EXPECT_EQ(result.steps[3].frames_after[1], 0);
    EXPECT_EQ(result.steps[3].frames_after[2], 1);

    // Step 5: page 0 is a hit and FIFO order does not change.
    EXPECT_TRUE(result.steps[4].hit);
    EXPECT_FALSE(result.steps[4].fault);
    EXPECT_EQ(result.steps[4].frame_index, 1);
    EXPECT_FALSE(result.steps[4].replaced_page.has_value());
}

TEST(VirtualMemoryLru, ClassicReferenceString) {
    const auto result = minios::simulate_virtual_memory("lru", 3, kClassicReferences);
    EXPECT_EQ(result.faults, 12);
    EXPECT_EQ(result.hits, 8);
    EXPECT_NEAR(result.hit_ratio, 8.0 / 20.0, 1e-9);
    EXPECT_NEAR(result.fault_ratio, 12.0 / 20.0, 1e-9);

    // Step 6: page 3 evicts page 1, the least recently used page.
    EXPECT_TRUE(result.steps[5].fault);
    EXPECT_EQ(result.steps[5].replaced_page, 1);
    EXPECT_EQ(result.steps[5].frame_index, 2);
    EXPECT_EQ(result.steps[5].frames_after[0], 2);
    EXPECT_EQ(result.steps[5].frames_after[1], 0);
    EXPECT_EQ(result.steps[5].frames_after[2], 3);

    // Step 14: page 1 evicts page 0.
    EXPECT_TRUE(result.steps[13].fault);
    EXPECT_EQ(result.steps[13].replaced_page, 0);
    EXPECT_EQ(result.steps[13].frame_index, 0);
}

TEST(VirtualMemoryOptimal, ClassicReferenceString) {
    const auto result = minios::simulate_virtual_memory("optimal", 3, kClassicReferences);
    EXPECT_EQ(result.faults, 9);
    EXPECT_EQ(result.hits, 11);
    EXPECT_NEAR(result.hit_ratio, 11.0 / 20.0, 1e-9);
    EXPECT_NEAR(result.fault_ratio, 9.0 / 20.0, 1e-9);

    // Step 4: page 2 replaces page 7, whose next use is farthest away.
    EXPECT_TRUE(result.steps[3].fault);
    EXPECT_EQ(result.steps[3].replaced_page, 7);
    EXPECT_EQ(result.steps[3].frame_index, 0);

    // Step 6: page 3 replaces page 1.
    EXPECT_TRUE(result.steps[5].fault);
    EXPECT_EQ(result.steps[5].replaced_page, 1);
    EXPECT_EQ(result.steps[5].frame_index, 2);
}

TEST(VirtualMemory, SingleFrameReplacesOnEveryMiss) {
    for (const std::string& algorithm : {"fifo", "lru", "optimal"}) {
        const auto result = minios::simulate_virtual_memory(
            algorithm, 1, {1, 1, 2, 1, 2, 2});
        EXPECT_EQ(result.faults, 4) << algorithm;
        EXPECT_EQ(result.hits, 2) << algorithm;
        ASSERT_EQ(result.steps.size(), 6);
        for (const auto& step : result.steps) {
            EXPECT_EQ(step.frames_after.size(), 1);
            EXPECT_TRUE(step.frames_after[0].has_value());
        }
    }
}

TEST(VirtualMemory, EmptyReferenceStringProducesZeroStatistics) {
    for (const std::string& algorithm : {"fifo", "lru", "optimal"}) {
        const auto result = minios::simulate_virtual_memory(algorithm, 3, {});
        EXPECT_TRUE(result.steps.empty());
        EXPECT_EQ(result.faults, 0);
        EXPECT_EQ(result.hits, 0);
        EXPECT_DOUBLE_EQ(result.hit_ratio, 0.0);
        EXPECT_DOUBLE_EQ(result.fault_ratio, 0.0);
    }
}

TEST(VirtualMemory, TracksStepByStepFrameContents) {
    const std::vector<long long> references = {1, 2, 3, 1, 4};
    const auto fifo = minios::simulate_virtual_memory("fifo", 2, references);

    ASSERT_EQ(fifo.steps.size(), 5);
    EXPECT_EQ(fifo.steps[0].frames_before, (std::vector<std::optional<long long>>{std::nullopt, std::nullopt}));
    EXPECT_EQ(fifo.steps[0].frames_after, (std::vector<std::optional<long long>>{1, std::nullopt}));
    EXPECT_EQ(fifo.steps[1].frames_after, (std::vector<std::optional<long long>>{1, 2}));
    EXPECT_EQ(fifo.steps[2].replaced_page, 1);
    EXPECT_EQ(fifo.steps[2].frames_after, (std::vector<std::optional<long long>>{3, 2}));
    EXPECT_EQ(fifo.steps[3].replaced_page, 2);
    EXPECT_EQ(fifo.steps[3].frames_after, (std::vector<std::optional<long long>>{3, 1}));
    EXPECT_EQ(fifo.steps[4].replaced_page, 3);
    EXPECT_EQ(fifo.steps[4].frames_after, (std::vector<std::optional<long long>>{4, 1}));
    EXPECT_EQ(fifo.faults, 5);
    EXPECT_EQ(fifo.hits, 0);

    const auto optimal = minios::simulate_virtual_memory("optimal", 2, references);
    ASSERT_EQ(optimal.steps.size(), 5);
    EXPECT_EQ(optimal.steps[2].replaced_page, 2);
    EXPECT_EQ(optimal.steps[2].frames_after, (std::vector<std::optional<long long>>{1, 3}));
    EXPECT_TRUE(optimal.steps[3].hit);
    EXPECT_EQ(optimal.steps[3].frame_index, 0);
    EXPECT_EQ(optimal.steps[4].replaced_page, 1);
    EXPECT_EQ(optimal.steps[4].frames_after, (std::vector<std::optional<long long>>{4, 3}));
    EXPECT_EQ(optimal.faults, 4);
    EXPECT_EQ(optimal.hits, 1);
}

TEST(VirtualMemoryFifo, ShowsBeladysAnomaly) {
    const std::vector<long long> references = {1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5};
    const auto three_frames = minios::simulate_virtual_memory("fifo", 3, references);
    const auto four_frames = minios::simulate_virtual_memory("fifo", 4, references);
    EXPECT_EQ(three_frames.faults, 9);
    EXPECT_EQ(four_frames.faults, 10);
}

TEST(VirtualMemory, RejectsInvalidInputs) {
    expect_validation_error(
        []() { minios::simulate_virtual_memory("clock", 3, {1, 2}); }, "unknown_algorithm");
    expect_validation_error(
        []() { minios::simulate_virtual_memory("fifo", 0, {1, 2}); }, "invalid_frame_count");
    expect_validation_error(
        []() { minios::simulate_virtual_memory("lru", 1001, {1, 2}); }, "invalid_frame_count");
    expect_validation_error(
        []() { minios::simulate_virtual_memory("optimal", 3, {1, -2}); }, "invalid_page_number");
}

TEST(VirtualMemory, LargeReferenceStringKeepsTotalsAndRatiosConsistent) {
    std::vector<long long> references;
    references.reserve(10000);
    for (int i = 0; i < 10000; ++i) {
        references.push_back((i * 37 + (i / 11) * 13) % 128);
    }

    for (const std::string& algorithm : {"fifo", "lru", "optimal"}) {
        const auto result = minios::simulate_virtual_memory(algorithm, 32, references);
        ASSERT_EQ(result.steps.size(), references.size());
        EXPECT_EQ(result.hits + result.faults, static_cast<long long>(references.size()));
        EXPECT_NEAR(result.hit_ratio + result.fault_ratio, 1.0, 1e-9);
        EXPECT_GE(result.hits, 0);
        EXPECT_GE(result.faults, 32);
        for (std::size_t i = 0; i < result.steps.size(); ++i) {
            EXPECT_EQ(result.steps[i].step, static_cast<int>(i + 1));
            EXPECT_EQ(result.steps[i].page, references[i]);
            EXPECT_EQ(result.steps[i].hit, !result.steps[i].fault);
            ASSERT_EQ(result.steps[i].frames_before.size(), 32u);
            ASSERT_EQ(result.steps[i].frames_after.size(), 32u);
        }
    }
}

}  // namespace
