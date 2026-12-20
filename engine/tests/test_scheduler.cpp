#include "minios/error.hpp"
#include "minios/scheduler.hpp"

#include <gtest/gtest.h>

#include <functional>
#include <optional>
#include <stdexcept>
#include <string>
#include <tuple>
#include <vector>

namespace {

using minios::GanttSegment;
using minios::ProcessInput;
using minios::ProcessResult;
using minios::ScheduleResult;
using minios::SchedulingAlgorithm;
using minios::ValidationError;

ProcessInput make_process(
    const std::string& id,
    long long arrival,
    long long burst,
    long long priority = 0) {
    return ProcessInput{id, arrival, burst, priority};
}

const ProcessResult& by_id(const ScheduleResult& result, const std::string& id) {
    for (const auto& process : result.processes) {
        if (process.id == id) {
            return process;
        }
    }
    throw std::runtime_error("Process not found: " + id);
}

struct ExpectedSegment {
    std::optional<std::string> process_id;
    long long start;
    long long end;
};

void expect_gantt(const ScheduleResult& result, const std::vector<ExpectedSegment>& expected) {
    ASSERT_EQ(result.gantt.size(), expected.size());
    for (std::size_t i = 0; i < expected.size(); ++i) {
        EXPECT_EQ(result.gantt[i].process_id, expected[i].process_id) << "segment " << i;
        EXPECT_EQ(result.gantt[i].start, expected[i].start) << "segment " << i;
        EXPECT_EQ(result.gantt[i].end, expected[i].end) << "segment " << i;
    }
}

void expect_validation_error(const std::function<void()>& action, const std::string& code) {
    try {
        action();
        FAIL() << "Expected ValidationError with code " << code;
    } catch (const ValidationError& error) {
        EXPECT_EQ(error.code(), code);
    }
}

void expect_gantt_invariants(const ScheduleResult& result) {
    long long cursor = 0;
    for (std::size_t i = 0; i < result.gantt.size(); ++i) {
        const auto& segment = result.gantt[i];
        EXPECT_EQ(segment.start, cursor) << "segment " << i;
        EXPECT_LT(segment.start, segment.end) << "segment " << i;
        if (i > 0) {
            EXPECT_NE(result.gantt[i - 1].process_id, segment.process_id)
                << "adjacent segments must be merged at " << i;
        }
        cursor = segment.end;
    }
    EXPECT_EQ(cursor, result.metrics.total_time);
}

TEST(SchedulerFcfs, BasicMetricsAndGantt) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::FirstComeFirstServed,
        {make_process("P1", 0, 5), make_process("P2", 1, 3), make_process("P3", 2, 8)});

    EXPECT_EQ(result.algorithm, "fcfs");
    EXPECT_EQ(result.quantum, 0);
    expect_gantt(result, {{"P1", 0, 5}, {"P2", 5, 8}, {"P3", 8, 16}});

    EXPECT_EQ(by_id(result, "P1").completion_time, 5);
    EXPECT_EQ(by_id(result, "P2").completion_time, 8);
    EXPECT_EQ(by_id(result, "P3").completion_time, 16);
    EXPECT_EQ(by_id(result, "P1").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 4);
    EXPECT_EQ(by_id(result, "P3").waiting_time, 6);
    EXPECT_EQ(by_id(result, "P1").turnaround_time, 5);
    EXPECT_EQ(by_id(result, "P2").turnaround_time, 7);
    EXPECT_EQ(by_id(result, "P3").turnaround_time, 14);
    EXPECT_EQ(by_id(result, "P1").response_time, 0);
    EXPECT_EQ(by_id(result, "P2").response_time, 4);
    EXPECT_EQ(by_id(result, "P3").response_time, 6);
    EXPECT_EQ(by_id(result, "P1").remaining_time, 0);

    EXPECT_NEAR(result.metrics.average_waiting_time, 10.0 / 3.0, 1e-9);
    EXPECT_NEAR(result.metrics.average_turnaround_time, 26.0 / 3.0, 1e-9);
    EXPECT_NEAR(result.metrics.average_response_time, 10.0 / 3.0, 1e-9);
    EXPECT_NEAR(result.metrics.cpu_utilization, 1.0, 1e-9);
    EXPECT_NEAR(result.metrics.throughput, 3.0 / 16.0, 1e-9);
    EXPECT_EQ(result.metrics.context_switches, 2);
    EXPECT_EQ(result.metrics.total_time, 16);
    EXPECT_EQ(result.metrics.busy_time, 16);
    EXPECT_EQ(result.metrics.idle_time, 0);
    expect_gantt_invariants(result);
}

TEST(SchedulerFcfs, HandlesIdleCpuBeforeAndBetweenProcesses) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::FirstComeFirstServed,
        {make_process("P1", 3, 2), make_process("P2", 5, 1)});

    expect_gantt(result, {{std::nullopt, 0, 3}, {"P1", 3, 5}, {"P2", 5, 6}});
    EXPECT_EQ(by_id(result, "P1").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 0);
    EXPECT_EQ(result.metrics.total_time, 6);
    EXPECT_EQ(result.metrics.busy_time, 3);
    EXPECT_EQ(result.metrics.idle_time, 3);
    EXPECT_NEAR(result.metrics.cpu_utilization, 0.5, 1e-9);
    EXPECT_NEAR(result.metrics.throughput, 2.0 / 6.0, 1e-9);
    EXPECT_EQ(result.metrics.context_switches, 1);
    expect_gantt_invariants(result);
}

TEST(SchedulerFcfs, BreaksEqualArrivalTiesByInputOrder) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::FirstComeFirstServed,
        {make_process("P1", 0, 2), make_process("P2", 0, 3)});

    expect_gantt(result, {{"P1", 0, 2}, {"P2", 2, 5}});
    EXPECT_EQ(by_id(result, "P2").waiting_time, 2);
}

TEST(SchedulerSjf, NonPreemptiveShortestJobFirst) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::ShortestJobFirst,
        {make_process("P1", 0, 7),
         make_process("P2", 2, 4),
         make_process("P3", 4, 1),
         make_process("P4", 5, 4)});

    expect_gantt(result, {{"P1", 0, 7}, {"P3", 7, 8}, {"P2", 8, 12}, {"P4", 12, 16}});
    EXPECT_EQ(by_id(result, "P1").completion_time, 7);
    EXPECT_EQ(by_id(result, "P2").completion_time, 12);
    EXPECT_EQ(by_id(result, "P3").completion_time, 8);
    EXPECT_EQ(by_id(result, "P4").completion_time, 16);
    EXPECT_EQ(by_id(result, "P1").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 6);
    EXPECT_EQ(by_id(result, "P3").waiting_time, 3);
    EXPECT_EQ(by_id(result, "P4").waiting_time, 7);
    EXPECT_NEAR(result.metrics.average_waiting_time, 4.0, 1e-9);
    EXPECT_EQ(result.metrics.context_switches, 3);
    expect_gantt_invariants(result);
}

TEST(SchedulerSjf, HandlesIdlePeriods) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::ShortestJobFirst,
        {make_process("P1", 5, 3), make_process("P2", 2, 2)});

    expect_gantt(result, {{std::nullopt, 0, 2}, {"P2", 2, 4}, {std::nullopt, 4, 5}, {"P1", 5, 8}});
    EXPECT_EQ(by_id(result, "P1").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 0);
    EXPECT_EQ(result.metrics.total_time, 8);
    EXPECT_EQ(result.metrics.busy_time, 5);
    EXPECT_EQ(result.metrics.idle_time, 3);
    EXPECT_EQ(result.metrics.context_switches, 1);
    expect_gantt_invariants(result);
}

TEST(SchedulerSrtf, PreemptsWhenRemainingTimeIsShorter) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::ShortestRemainingTimeFirst,
        {make_process("P1", 0, 8),
         make_process("P2", 1, 4),
         make_process("P3", 2, 9),
         make_process("P4", 3, 5)});

    expect_gantt(result,
                 {{"P1", 0, 1}, {"P2", 1, 5}, {"P4", 5, 10}, {"P1", 10, 17}, {"P3", 17, 26}});
    EXPECT_EQ(by_id(result, "P1").completion_time, 17);
    EXPECT_EQ(by_id(result, "P2").completion_time, 5);
    EXPECT_EQ(by_id(result, "P3").completion_time, 26);
    EXPECT_EQ(by_id(result, "P4").completion_time, 10);
    EXPECT_EQ(by_id(result, "P1").waiting_time, 9);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P3").waiting_time, 15);
    EXPECT_EQ(by_id(result, "P4").waiting_time, 2);
    EXPECT_EQ(by_id(result, "P1").response_time, 0);
    EXPECT_EQ(by_id(result, "P2").response_time, 0);
    EXPECT_EQ(by_id(result, "P3").response_time, 15);
    EXPECT_EQ(by_id(result, "P4").response_time, 2);
    EXPECT_NEAR(result.metrics.average_waiting_time, 6.5, 1e-9);
    EXPECT_NEAR(result.metrics.average_turnaround_time, 13.0, 1e-9);
    EXPECT_NEAR(result.metrics.average_response_time, 4.25, 1e-9);
    EXPECT_EQ(result.metrics.context_switches, 4);
    expect_gantt_invariants(result);
}

TEST(SchedulerSrtf, DoesNotPreemptOnEqualRemainingTime) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::ShortestRemainingTimeFirst,
        {make_process("P1", 0, 5), make_process("P2", 1, 5)});

    expect_gantt(result, {{"P1", 0, 5}, {"P2", 5, 10}});
    EXPECT_EQ(by_id(result, "P1").completion_time, 5);
    EXPECT_EQ(by_id(result, "P2").completion_time, 10);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 4);
    EXPECT_EQ(result.metrics.context_switches, 1);
    expect_gantt_invariants(result);
}

TEST(SchedulerSrtf, HandlesIdlePeriods) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::ShortestRemainingTimeFirst,
        {make_process("P1", 2, 3), make_process("P2", 5, 1)});

    expect_gantt(result, {{std::nullopt, 0, 2}, {"P1", 2, 5}, {"P2", 5, 6}});
    EXPECT_EQ(by_id(result, "P1").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 0);
    EXPECT_EQ(result.metrics.idle_time, 2);
    expect_gantt_invariants(result);
}

TEST(SchedulerRoundRobin, UsesQuantumAndRequeuesCorrectly) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::RoundRobin,
        {make_process("P1", 0, 5), make_process("P2", 1, 3), make_process("P3", 2, 1)},
        2);

    EXPECT_EQ(result.algorithm, "round_robin");
    EXPECT_EQ(result.quantum, 2);
    expect_gantt(result,
                 {{"P1", 0, 2}, {"P2", 2, 4}, {"P3", 4, 5}, {"P1", 5, 7}, {"P2", 7, 8}, {"P1", 8, 9}});
    EXPECT_EQ(by_id(result, "P1").completion_time, 9);
    EXPECT_EQ(by_id(result, "P2").completion_time, 8);
    EXPECT_EQ(by_id(result, "P3").completion_time, 5);
    EXPECT_EQ(by_id(result, "P1").waiting_time, 4);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 4);
    EXPECT_EQ(by_id(result, "P3").waiting_time, 2);
    EXPECT_EQ(by_id(result, "P1").response_time, 0);
    EXPECT_EQ(by_id(result, "P2").response_time, 1);
    EXPECT_EQ(by_id(result, "P3").response_time, 2);
    EXPECT_EQ(result.metrics.context_switches, 5);
    EXPECT_NEAR(result.metrics.cpu_utilization, 1.0, 1e-9);
    expect_gantt_invariants(result);
}

TEST(SchedulerRoundRobin, QuantumOneAlternatesReadyProcesses) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::RoundRobin,
        {make_process("P1", 0, 3), make_process("P2", 0, 2)},
        1);

    expect_gantt(result,
                 {{"P1", 0, 1}, {"P2", 1, 2}, {"P1", 2, 3}, {"P2", 3, 4}, {"P1", 4, 5}});
    EXPECT_EQ(by_id(result, "P1").completion_time, 5);
    EXPECT_EQ(by_id(result, "P2").completion_time, 4);
    EXPECT_EQ(by_id(result, "P1").waiting_time, 2);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 2);
    EXPECT_EQ(result.metrics.context_switches, 4);
    expect_gantt_invariants(result);
}

TEST(SchedulerRoundRobin, QuantumLargerThanBurstRunsToCompletion) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::RoundRobin,
        {make_process("P1", 0, 2), make_process("P2", 0, 3)},
        5);

    expect_gantt(result, {{"P1", 0, 2}, {"P2", 2, 5}});
    EXPECT_EQ(by_id(result, "P2").waiting_time, 2);
    EXPECT_EQ(result.metrics.context_switches, 1);
    expect_gantt_invariants(result);
}

TEST(SchedulerRoundRobin, HandlesIdlePeriods) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::RoundRobin,
        {make_process("P1", 0, 2), make_process("P2", 4, 2)},
        2);

    expect_gantt(result, {{"P1", 0, 2}, {std::nullopt, 2, 4}, {"P2", 4, 6}});
    EXPECT_EQ(result.metrics.total_time, 6);
    EXPECT_EQ(result.metrics.busy_time, 4);
    EXPECT_EQ(result.metrics.idle_time, 2);
    EXPECT_NEAR(result.metrics.cpu_utilization, 4.0 / 6.0, 1e-9);
    EXPECT_EQ(result.metrics.context_switches, 1);
    expect_gantt_invariants(result);
}

TEST(SchedulerPriority, NonPreemptiveUsesLowerNumberAsHigherPriority) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::PriorityNonPreemptive,
        {make_process("P1", 0, 4, 3), make_process("P2", 1, 2, 1), make_process("P3", 2, 5, 2)});

    expect_gantt(result, {{"P1", 0, 4}, {"P2", 4, 6}, {"P3", 6, 11}});
    EXPECT_EQ(by_id(result, "P1").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 3);
    EXPECT_EQ(by_id(result, "P3").waiting_time, 4);
    EXPECT_NEAR(result.metrics.average_waiting_time, 7.0 / 3.0, 1e-9);
    EXPECT_EQ(result.metrics.context_switches, 2);
    expect_gantt_invariants(result);
}

TEST(SchedulerPriority, PreemptivePreemptsForHigherPriority) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::PriorityPreemptive,
        {make_process("P1", 0, 5, 3), make_process("P2", 1, 2, 1), make_process("P3", 2, 4, 2)});

    expect_gantt(result, {{"P1", 0, 1}, {"P2", 1, 3}, {"P3", 3, 7}, {"P1", 7, 11}});
    EXPECT_EQ(by_id(result, "P1").completion_time, 11);
    EXPECT_EQ(by_id(result, "P2").completion_time, 3);
    EXPECT_EQ(by_id(result, "P3").completion_time, 7);
    EXPECT_EQ(by_id(result, "P1").waiting_time, 6);
    EXPECT_EQ(by_id(result, "P2").waiting_time, 0);
    EXPECT_EQ(by_id(result, "P3").waiting_time, 1);
    EXPECT_EQ(by_id(result, "P1").response_time, 0);
    EXPECT_EQ(by_id(result, "P2").response_time, 0);
    EXPECT_EQ(by_id(result, "P3").response_time, 1);
    EXPECT_EQ(result.metrics.context_switches, 3);
    expect_gantt_invariants(result);
}

TEST(SchedulerPriority, EqualPriorityDoesNotPreempt) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::PriorityPreemptive,
        {make_process("P1", 0, 4, 1), make_process("P2", 1, 2, 1)});

    expect_gantt(result, {{"P1", 0, 4}, {"P2", 4, 6}});
    EXPECT_EQ(by_id(result, "P2").waiting_time, 3);
    EXPECT_EQ(result.metrics.context_switches, 1);
    expect_gantt_invariants(result);
}

TEST(SchedulerPriority, BreaksEqualPriorityTiesByArrivalThenInputOrder) {
    const auto result = minios::simulate_schedule(
        SchedulingAlgorithm::PriorityNonPreemptive,
        {make_process("P1", 0, 3, 2),
         make_process("P2", 0, 2, 2),
         make_process("P3", 0, 1, 2)});

    expect_gantt(result, {{"P1", 0, 3}, {"P2", 3, 5}, {"P3", 5, 6}});
    EXPECT_EQ(by_id(result, "P2").waiting_time, 3);
    EXPECT_EQ(by_id(result, "P3").waiting_time, 5);
}

TEST(Scheduler, EmptyInputProducesZeroMetricsForEveryAlgorithm) {
    const std::vector<SchedulingAlgorithm> algorithms = {
        SchedulingAlgorithm::FirstComeFirstServed,
        SchedulingAlgorithm::ShortestJobFirst,
        SchedulingAlgorithm::ShortestRemainingTimeFirst,
        SchedulingAlgorithm::RoundRobin,
        SchedulingAlgorithm::PriorityNonPreemptive,
        SchedulingAlgorithm::PriorityPreemptive,
    };

    for (const auto algorithm : algorithms) {
        const auto result = minios::simulate_schedule(algorithm, {}, 2);
        EXPECT_TRUE(result.processes.empty());
        EXPECT_TRUE(result.gantt.empty());
        EXPECT_EQ(result.metrics.total_time, 0);
        EXPECT_EQ(result.metrics.busy_time, 0);
        EXPECT_EQ(result.metrics.idle_time, 0);
        EXPECT_EQ(result.metrics.context_switches, 0);
        EXPECT_DOUBLE_EQ(result.metrics.average_waiting_time, 0.0);
        EXPECT_DOUBLE_EQ(result.metrics.average_turnaround_time, 0.0);
        EXPECT_DOUBLE_EQ(result.metrics.average_response_time, 0.0);
        EXPECT_DOUBLE_EQ(result.metrics.cpu_utilization, 0.0);
        EXPECT_DOUBLE_EQ(result.metrics.throughput, 0.0);
    }
}

TEST(Scheduler, RejectsInvalidInputs) {
    expect_validation_error(
        []() {
            minios::simulate_schedule(
                SchedulingAlgorithm::FirstComeFirstServed,
                {make_process("P1", 0, 2), make_process("P1", 1, 2)});
        },
        "duplicate_process_id");
    expect_validation_error(
        []() {
            minios::simulate_schedule(
                SchedulingAlgorithm::FirstComeFirstServed, {make_process("", 0, 2)});
        },
        "invalid_process_id");
    expect_validation_error(
        []() {
            minios::simulate_schedule(
                SchedulingAlgorithm::FirstComeFirstServed, {make_process("P1", -1, 2)});
        },
        "invalid_arrival_time");
    expect_validation_error(
        []() {
            minios::simulate_schedule(
                SchedulingAlgorithm::FirstComeFirstServed, {make_process("P1", 0, 0)});
        },
        "invalid_burst_time");
    expect_validation_error(
        []() {
            minios::simulate_schedule(
                SchedulingAlgorithm::RoundRobin, {make_process("P1", 0, 2)}, 0);
        },
        "invalid_quantum");
    expect_validation_error(
        []() { minios::parse_scheduling_algorithm("magic_scheduler"); },
        "unknown_algorithm");
}

TEST(Scheduler, LargeWorkloadCompletesAndKeepsGanttInvariants) {
    std::vector<ProcessInput> processes;
    for (int i = 0; i < 200; ++i) {
        processes.push_back(make_process(
            "P" + std::to_string(i),
            (i * 7) % 31,
            1 + (i * 13) % 19,
            (i * 5) % 9));
    }

    const std::vector<SchedulingAlgorithm> algorithms = {
        SchedulingAlgorithm::FirstComeFirstServed,
        SchedulingAlgorithm::ShortestJobFirst,
        SchedulingAlgorithm::ShortestRemainingTimeFirst,
        SchedulingAlgorithm::RoundRobin,
        SchedulingAlgorithm::PriorityNonPreemptive,
        SchedulingAlgorithm::PriorityPreemptive,
    };

    for (const auto algorithm : algorithms) {
        const auto first = minios::simulate_schedule(algorithm, processes, 3);
        const auto second = minios::simulate_schedule(algorithm, processes, 3);

        ASSERT_EQ(first.processes.size(), processes.size());
        ASSERT_EQ(first.gantt.size(), second.gantt.size());
        EXPECT_EQ(first.metrics.total_time, second.metrics.total_time);
        EXPECT_EQ(first.metrics.context_switches, second.metrics.context_switches);
        EXPECT_DOUBLE_EQ(first.metrics.average_waiting_time, second.metrics.average_waiting_time);
        expect_gantt_invariants(first);

        long long burst_sum = 0;
        for (const auto& process : first.processes) {
            EXPECT_EQ(process.remaining_time, 0);
            EXPECT_GE(process.waiting_time, 0);
            EXPECT_GE(process.response_time, 0);
            EXPECT_LE(process.response_time, process.waiting_time);
            EXPECT_EQ(process.turnaround_time, process.waiting_time + process.burst_time);
            EXPECT_EQ(process.completion_time, process.arrival_time + process.turnaround_time);
            burst_sum += process.burst_time;
        }
        EXPECT_EQ(first.metrics.busy_time, burst_sum);
        EXPECT_EQ(first.metrics.idle_time, first.metrics.total_time - burst_sum);
        EXPECT_GE(first.metrics.cpu_utilization, 0.0);
        EXPECT_LE(first.metrics.cpu_utilization, 1.0);
    }
}

}  // namespace
