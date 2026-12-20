#include "minios/deadlock.hpp"
#include "minios/error.hpp"

#include <gtest/gtest.h>

#include <functional>
#include <string>
#include <vector>

namespace {

using minios::BankersResult;
using minios::DeadlockDetectionResult;
using minios::DeadlockInput;
using minios::ValidationError;

void expect_validation_error(const std::function<void()>& action, const std::string& code) {
    try {
        action();
        FAIL() << "Expected ValidationError with code " << code;
    } catch (const ValidationError& error) {
        EXPECT_EQ(error.code(), code);
    }
}

DeadlockInput classic_safe_input() {
    DeadlockInput input;
    input.processes = {"P0", "P1", "P2", "P3", "P4"};
    input.resources = {"A", "B", "C"};
    input.allocation = {
        {0, 1, 0},
        {2, 0, 0},
        {3, 0, 2},
        {2, 1, 1},
        {0, 0, 2},
    };
    input.maximum = {
        {7, 5, 3},
        {3, 2, 2},
        {9, 0, 2},
        {2, 2, 2},
        {4, 3, 3},
    };
    input.available = {3, 3, 2};
    return input;
}

TEST(BankersAlgorithm, ClassicSafeStateProducesSafeSequence) {
    const auto result = minios::bankers_algorithm(classic_safe_input());
    EXPECT_TRUE(result.safe);
    EXPECT_EQ(result.safe_sequence,
              (std::vector<std::string>{"P1", "P3", "P0", "P2", "P4"}));
    EXPECT_TRUE(result.unfinished_processes.empty());
    ASSERT_EQ(result.need.size(), 5u);
    EXPECT_EQ(result.need[0], (std::vector<long long>{7, 4, 3}));
    EXPECT_EQ(result.need[1], (std::vector<long long>{1, 2, 2}));
    EXPECT_EQ(result.need[2], (std::vector<long long>{6, 0, 0}));
    EXPECT_EQ(result.need[3], (std::vector<long long>{0, 1, 1}));
    EXPECT_EQ(result.need[4], (std::vector<long long>{4, 3, 1}));

    ASSERT_EQ(result.work_trace.size(), 5u);
    EXPECT_EQ(result.work_trace[0].process, "P1");
    EXPECT_EQ(result.work_trace[0].work_before, (std::vector<long long>{3, 3, 2}));
    EXPECT_EQ(result.work_trace[0].work_after, (std::vector<long long>{5, 3, 2}));
    EXPECT_EQ(result.work_trace[4].process, "P4");
    EXPECT_EQ(result.work_trace[4].work_after, (std::vector<long long>{10, 5, 7}));
    EXPECT_FALSE(result.explanation.empty());
}

TEST(BankersAlgorithm, DetectsUnsafeState) {
    DeadlockInput input;
    input.processes = {"P0", "P1"};
    input.resources = {"A", "B"};
    input.allocation = {{1, 0}, {0, 1}};
    input.maximum = {{2, 1}, {1, 2}};
    input.available = {0, 0};

    const auto result = minios::bankers_algorithm(input);
    EXPECT_FALSE(result.safe);
    EXPECT_TRUE(result.safe_sequence.empty());
    EXPECT_EQ(result.unfinished_processes, (std::vector<std::string>{"P0", "P1"}));
    EXPECT_NE(result.explanation.find("Unsafe"), std::string::npos);
    EXPECT_NE(result.explanation.find("does not by itself prove a deadlock"), std::string::npos);
}

TEST(BankersAlgorithm, UnsafeStateCanExistWithoutADeadlock) {
    DeadlockInput input;
    input.processes = {"P0", "P1"};
    input.resources = {"A", "B"};
    input.allocation = {{1, 0}, {0, 1}};
    input.maximum = {{2, 1}, {1, 1}};
    input.available = {0, 0};

    const auto result = minios::bankers_algorithm(input);
    EXPECT_FALSE(result.safe);
    EXPECT_TRUE(result.safe_sequence.empty());
    EXPECT_EQ(result.unfinished_processes, (std::vector<std::string>{"P0", "P1"}));

    // Neither process is requesting resources right now, so detection finds no
    // deadlock. Banker's algorithm still reports unsafe because their maximum
    // future claims cannot both be guaranteed.
    DeadlockInput detection_input = input;
    detection_input.request = {{0, 0}, {0, 0}};
    const auto detection = minios::detect_deadlock(detection_input);
    EXPECT_FALSE(detection.deadlocked);
    EXPECT_EQ(detection.completed_sequence, (std::vector<std::string>{"P0", "P1"}));
}

TEST(BankersAlgorithm, RejectsAllocationAboveMaximum) {
    DeadlockInput input = classic_safe_input();
    input.allocation[0][0] = 8;
    expect_validation_error(
        [&]() { minios::bankers_algorithm(input); }, "allocation_exceeds_maximum");
}

TEST(BankersAlgorithm, HandlesEmptyProcessSet) {
    DeadlockInput input;
    input.processes = {};
    input.resources = {"A"};
    input.allocation = {};
    input.maximum = {};
    input.available = {1};

    const auto result = minios::bankers_algorithm(input);
    EXPECT_TRUE(result.safe);
    EXPECT_TRUE(result.safe_sequence.empty());
    EXPECT_TRUE(result.work_trace.empty());
}

TEST(DeadlockDetection, FindsDeadlockAndResourceAllocationGraphCycle) {
    DeadlockInput input;
    input.processes = {"P0", "P1"};
    input.resources = {"R0", "R1"};
    input.allocation = {{1, 0}, {0, 1}};
    input.request = {{0, 1}, {1, 0}};
    input.available = {0, 0};

    const auto result = minios::detect_deadlock(input);
    EXPECT_TRUE(result.deadlocked);
    EXPECT_EQ(result.deadlocked_processes, (std::vector<std::string>{"P0", "P1"}));
    EXPECT_TRUE(result.completed_sequence.empty());
    EXPECT_TRUE(result.work_trace.empty());
    ASSERT_EQ(result.graph_edges.size(), 4u);
    EXPECT_EQ(result.graph_edges[0].from, "R0");
    EXPECT_EQ(result.graph_edges[0].to, "P0");
    EXPECT_EQ(result.graph_edges[0].type, "allocation");
    EXPECT_EQ(result.graph_edges[1].from, "P0");
    EXPECT_EQ(result.graph_edges[1].to, "R1");
    EXPECT_EQ(result.graph_edges[1].type, "request");
    ASSERT_FALSE(result.cycles.empty());
    EXPECT_NE(result.explanation.find("Deadlock detected"), std::string::npos);
}

TEST(DeadlockDetection, FindsNoDeadlockWhenAProcessCanFinish) {
    DeadlockInput input;
    input.processes = {"P0", "P1"};
    input.resources = {"R0", "R1"};
    input.allocation = {{1, 0}, {0, 1}};
    input.request = {{0, 1}, {0, 0}};
    input.available = {0, 0};

    const auto result = minios::detect_deadlock(input);
    EXPECT_FALSE(result.deadlocked);
    EXPECT_TRUE(result.deadlocked_processes.empty());
    EXPECT_EQ(result.completed_sequence, (std::vector<std::string>{"P1", "P0"}));
    ASSERT_EQ(result.work_trace.size(), 2u);
    EXPECT_EQ(result.work_trace[0].process, "P1");
    EXPECT_EQ(result.work_trace[0].work_before, (std::vector<long long>{0, 0}));
    EXPECT_EQ(result.work_trace[0].work_after, (std::vector<long long>{0, 1}));
    EXPECT_EQ(result.work_trace[1].process, "P0");
    EXPECT_EQ(result.work_trace[1].work_after, (std::vector<long long>{1, 1}));
    EXPECT_NE(result.explanation.find("No deadlock detected"), std::string::npos);
}

TEST(DeadlockDetection, UsesAvailableResourcesToResolveWait) {
    DeadlockInput input;
    input.processes = {"P0", "P1"};
    input.resources = {"R0", "R1"};
    input.allocation = {{1, 0}, {0, 1}};
    input.request = {{0, 1}, {1, 0}};
    input.available = {1, 0};

    const auto result = minios::detect_deadlock(input);
    EXPECT_FALSE(result.deadlocked);
    EXPECT_EQ(result.completed_sequence, (std::vector<std::string>{"P1", "P0"}));
}

TEST(DeadlockDetection, HandlesMultipleResourceUnits) {
    DeadlockInput input;
    input.processes = {"P0", "P1", "P2"};
    input.resources = {"R0", "R1"};
    input.allocation = {{1, 0}, {0, 1}, {0, 0}};
    input.request = {{0, 1}, {1, 0}, {0, 0}};
    input.available = {0, 0};

    const auto result = minios::detect_deadlock(input);
    // P2 needs nothing and finishes, but releases nothing. P0 and P1 remain stuck.
    EXPECT_TRUE(result.deadlocked);
    EXPECT_EQ(result.completed_sequence, (std::vector<std::string>{"P2"}));
    EXPECT_EQ(result.deadlocked_processes, (std::vector<std::string>{"P0", "P1"}));
}

TEST(Deadlock, RejectsInvalidDimensionsAndValues) {
    DeadlockInput input;
    input.processes = {"P0"};
    input.resources = {"R0"};
    input.allocation = {{1, 0}};
    input.request = {{0}};
    input.available = {0};
    expect_validation_error(
        [&]() { minios::detect_deadlock(input); }, "invalid_matrix_dimensions");

    DeadlockInput negative = input;
    negative.allocation = {{-1}};
    negative.request = {{0}};
    expect_validation_error(
        [&]() { minios::detect_deadlock(negative); }, "invalid_matrix_value");

    DeadlockInput duplicate = input;
    duplicate.processes = {"P0", "P0"};
    duplicate.allocation = {{1}, {0}};
    duplicate.request = {{0}, {0}};
    expect_validation_error(
        [&]() { minios::detect_deadlock(duplicate); }, "duplicate_process_name");

    DeadlockInput bad_available = input;
    bad_available.allocation = {{1}};
    bad_available.request = {{0}};
    bad_available.available = {0, 1};
    expect_validation_error(
        [&]() { minios::detect_deadlock(bad_available); }, "invalid_matrix_dimensions");
}

}  // namespace
