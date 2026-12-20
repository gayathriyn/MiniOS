#pragma once

#include <optional>
#include <string>
#include <vector>

namespace minios {

struct ProcessInput {
    std::string id;
    long long arrival_time = 0;
    long long burst_time = 1;
    long long priority = 0;
};

struct ProcessResult {
    std::string id;
    long long arrival_time = 0;
    long long burst_time = 0;
    long long priority = 0;
    long long remaining_time = 0;
    long long completion_time = 0;
    long long waiting_time = 0;
    long long turnaround_time = 0;
    long long response_time = 0;
};

struct GanttSegment {
    std::optional<std::string> process_id;  // nullopt represents an idle CPU.
    long long start = 0;
    long long end = 0;
};

struct ScheduleMetrics {
    double average_waiting_time = 0.0;
    double average_turnaround_time = 0.0;
    double average_response_time = 0.0;
    double cpu_utilization = 0.0;  // Fraction in [0, 1].
    double throughput = 0.0;       // Completed processes per time unit.
    long long context_switches = 0;
    long long total_time = 0;
    long long busy_time = 0;
    long long idle_time = 0;
};

struct ScheduleResult {
    std::string algorithm;
    long long quantum = 0;
    std::vector<ProcessResult> processes;
    std::vector<GanttSegment> gantt;
    ScheduleMetrics metrics;
};

enum class SchedulingAlgorithm {
    FirstComeFirstServed,
    ShortestJobFirst,
    ShortestRemainingTimeFirst,
    RoundRobin,
    PriorityNonPreemptive,
    PriorityPreemptive,
};

[[nodiscard]] SchedulingAlgorithm parse_scheduling_algorithm(const std::string& name);
[[nodiscard]] std::string scheduling_algorithm_name(SchedulingAlgorithm algorithm);

/// Simulates one CPU scheduling algorithm.
///
/// Time is discrete and measured in abstract time units. Lower numeric
/// priority values mean higher priority. Ties are broken deterministically by
/// arrival time and then by input order. The quantum is only used by Round
/// Robin, but it must always be positive when supplied.
[[nodiscard]] ScheduleResult simulate_schedule(
    SchedulingAlgorithm algorithm,
    const std::vector<ProcessInput>& processes,
    long long quantum = 2);

}  // namespace minios
