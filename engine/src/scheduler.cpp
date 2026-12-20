#include "minios/scheduler.hpp"

#include "minios/error.hpp"

#include <algorithm>
#include <deque>
#include <limits>
#include <numeric>
#include <sstream>
#include <unordered_set>

namespace minios {
namespace {

constexpr long long kInfinity = std::numeric_limits<long long>::max() / 4;
constexpr long long kMaxArrival = 1'000'000'000'000LL;
constexpr long long kMaxBurst = 1'000'000'000LL;
constexpr long long kMaxPriorityMagnitude = 1'000'000'000LL;

struct WorkProcess {
    ProcessInput input;
    long long remaining = 0;
    long long first_start = -1;
    long long completion = -1;
    int index = 0;
};

void append_gantt(
    std::vector<GanttSegment>& gantt,
    const std::optional<std::string>& process_id,
    long long start,
    long long end) {
    if (end <= start) {
        return;
    }
    if (!gantt.empty() && gantt.back().end == start && gantt.back().process_id == process_id) {
        gantt.back().end = end;
        return;
    }
    gantt.push_back(GanttSegment{process_id, start, end});
}

void validate_inputs(
    const std::vector<ProcessInput>& processes,
    long long quantum) {
    if (quantum <= 0 || quantum > kMaxBurst) {
        throw ValidationError("invalid_quantum", "Quantum must be between 1 and 1000000000.");
    }

    std::unordered_set<std::string> seen;
    for (const auto& process : processes) {
        if (process.id.empty() || process.id.size() > 64) {
            throw ValidationError(
                "invalid_process_id",
                "Each process id must be between 1 and 64 characters.");
        }
        if (!seen.insert(process.id).second) {
            throw ValidationError(
                "duplicate_process_id",
                "Duplicate process id: " + process.id);
        }
        if (process.arrival_time < 0 || process.arrival_time > kMaxArrival) {
            throw ValidationError(
                "invalid_arrival_time",
                "Arrival time for " + process.id + " must be between 0 and 1000000000000.");
        }
        if (process.burst_time <= 0 || process.burst_time > kMaxBurst) {
            throw ValidationError(
                "invalid_burst_time",
                "Burst time for " + process.id + " must be between 1 and 1000000000.");
        }
        if (process.priority < -kMaxPriorityMagnitude ||
            process.priority > kMaxPriorityMagnitude) {
            throw ValidationError(
                "invalid_priority",
                "Priority for " + process.id + " must be between -1000000000 and 1000000000.");
        }
    }
}

std::vector<WorkProcess> make_work(const std::vector<ProcessInput>& processes) {
    std::vector<WorkProcess> work;
    work.reserve(processes.size());
    for (std::size_t i = 0; i < processes.size(); ++i) {
        WorkProcess item;
        item.input = processes[i];
        item.remaining = processes[i].burst_time;
        item.index = static_cast<int>(i);
        work.push_back(std::move(item));
    }
    return work;
}

std::vector<int> arrival_order(const std::vector<WorkProcess>& work) {
    std::vector<int> order(work.size());
    std::iota(order.begin(), order.end(), 0);
    std::stable_sort(order.begin(), order.end(), [&](int a, int b) {
        if (work[a].input.arrival_time != work[b].input.arrival_time) {
            return work[a].input.arrival_time < work[b].input.arrival_time;
        }
        return work[a].index < work[b].index;
    });
    return order;
}

bool sjf_better(const WorkProcess& candidate, const WorkProcess& current) {
    if (candidate.input.burst_time != current.input.burst_time) {
        return candidate.input.burst_time < current.input.burst_time;
    }
    if (candidate.input.arrival_time != current.input.arrival_time) {
        return candidate.input.arrival_time < current.input.arrival_time;
    }
    return candidate.index < current.index;
}

bool priority_better(const WorkProcess& candidate, const WorkProcess& current) {
    if (candidate.input.priority != current.input.priority) {
        return candidate.input.priority < current.input.priority;
    }
    if (candidate.input.arrival_time != current.input.arrival_time) {
        return candidate.input.arrival_time < current.input.arrival_time;
    }
    return candidate.index < current.index;
}

bool srtf_better(const WorkProcess& candidate, const WorkProcess& current) {
    if (candidate.remaining != current.remaining) {
        return candidate.remaining < current.remaining;
    }
    if (candidate.input.arrival_time != current.input.arrival_time) {
        return candidate.input.arrival_time < current.input.arrival_time;
    }
    return candidate.index < current.index;
}

template <typename Better>
int take_best(std::vector<int>& ready, const std::vector<WorkProcess>& work, Better better) {
    std::size_t best_position = 0;
    for (std::size_t i = 1; i < ready.size(); ++i) {
        if (better(work[ready[i]], work[ready[best_position]])) {
            best_position = i;
        }
    }
    const int chosen = ready[best_position];
    ready.erase(ready.begin() + static_cast<std::ptrdiff_t>(best_position));
    return chosen;
}

ScheduleResult build_result(
    SchedulingAlgorithm algorithm,
    long long quantum,
    const std::vector<WorkProcess>& work,
    std::vector<GanttSegment> gantt,
    long long context_switches) {
    ScheduleResult result;
    result.algorithm = scheduling_algorithm_name(algorithm);
    result.quantum = algorithm == SchedulingAlgorithm::RoundRobin ? quantum : 0;
    result.gantt = std::move(gantt);

    const std::size_t count = work.size();
    double waiting_sum = 0.0;
    double turnaround_sum = 0.0;
    double response_sum = 0.0;
    long long total_time = 0;
    long long busy_time = 0;

    result.processes.reserve(count);
    for (const auto& item : work) {
        ProcessResult process;
        process.id = item.input.id;
        process.arrival_time = item.input.arrival_time;
        process.burst_time = item.input.burst_time;
        process.priority = item.input.priority;
        process.remaining_time = item.remaining;
        process.completion_time = item.completion;
        process.turnaround_time = item.completion - item.input.arrival_time;
        process.waiting_time = process.turnaround_time - item.input.burst_time;
        process.response_time = item.first_start >= 0
                                    ? item.first_start - item.input.arrival_time
                                    : 0;
        waiting_sum += static_cast<double>(process.waiting_time);
        turnaround_sum += static_cast<double>(process.turnaround_time);
        response_sum += static_cast<double>(process.response_time);
        total_time = std::max(total_time, item.completion);
        busy_time += item.input.burst_time;
        result.processes.push_back(std::move(process));
    }

    result.metrics.total_time = total_time;
    result.metrics.busy_time = busy_time;
    result.metrics.idle_time = total_time - busy_time;
    result.metrics.context_switches = context_switches;
    if (count > 0) {
        result.metrics.average_waiting_time = waiting_sum / static_cast<double>(count);
        result.metrics.average_turnaround_time = turnaround_sum / static_cast<double>(count);
        result.metrics.average_response_time = response_sum / static_cast<double>(count);
    }
    if (total_time > 0) {
        result.metrics.cpu_utilization =
            static_cast<double>(busy_time) / static_cast<double>(total_time);
        result.metrics.throughput =
            static_cast<double>(count) / static_cast<double>(total_time);
    }
    return result;
}

ScheduleResult simulate_fcfs(std::vector<WorkProcess> work, long long quantum) {
    const auto order = arrival_order(work);
    std::vector<GanttSegment> gantt;
    long long time = 0;
    long long previous = -1;
    long long switches = 0;

    for (const int index : order) {
        auto& process = work[index];
        if (time < process.input.arrival_time) {
            append_gantt(gantt, std::nullopt, time, process.input.arrival_time);
            time = process.input.arrival_time;
        }
        if (process.first_start < 0) {
            process.first_start = time;
        }
        append_gantt(gantt, process.input.id, time, time + process.input.burst_time);
        time += process.input.burst_time;
        process.remaining = 0;
        process.completion = time;
        if (previous != -1 && previous != index) {
            ++switches;
        }
        previous = index;
    }

    return build_result(
        SchedulingAlgorithm::FirstComeFirstServed, quantum, work, std::move(gantt), switches);
}

template <typename Better>
ScheduleResult simulate_non_preemptive(
    SchedulingAlgorithm algorithm,
    std::vector<WorkProcess> work,
    long long quantum,
    Better better) {
    const auto order = arrival_order(work);
    std::vector<int> ready;
    std::vector<GanttSegment> gantt;
    std::size_t next = 0;
    long long time = 0;
    long long previous = -1;
    long long switches = 0;
    int completed = 0;
    const int total = static_cast<int>(work.size());

    while (completed < total) {
        while (next < order.size() &&
               work[order[next]].input.arrival_time <= time) {
            ready.push_back(order[next]);
            ++next;
        }

        if (ready.empty()) {
            if (next >= order.size()) {
                break;
            }
            const long long next_arrival = work[order[next]].input.arrival_time;
            if (time < next_arrival) {
                append_gantt(gantt, std::nullopt, time, next_arrival);
                time = next_arrival;
            }
            continue;
        }

        const int chosen = take_best(ready, work, better);
        auto& process = work[chosen];
        if (process.first_start < 0) {
            process.first_start = time;
        }
        append_gantt(gantt, process.input.id, time, time + process.input.burst_time);
        time += process.input.burst_time;
        process.remaining = 0;
        process.completion = time;
        if (previous != -1 && previous != chosen) {
            ++switches;
        }
        previous = chosen;
        ++completed;
    }

    return build_result(algorithm, quantum, work, std::move(gantt), switches);
}

template <typename Better>
ScheduleResult simulate_preemptive(
    SchedulingAlgorithm algorithm,
    std::vector<WorkProcess> work,
    long long quantum,
    Better better,
    bool preempt_on_strictly_better) {
    const auto order = arrival_order(work);
    std::vector<int> ready;
    std::vector<GanttSegment> gantt;
    std::size_t next = 0;
    long long time = 0;
    long long previous = -1;
    long long switches = 0;
    int current = -1;
    int completed = 0;
    const int total = static_cast<int>(work.size());

    auto add_arrivals = [&]() {
        while (next < order.size() &&
               work[order[next]].input.arrival_time <= time) {
            ready.push_back(order[next]);
            ++next;
        }
    };

    while (completed < total) {
        add_arrivals();

        if (current == -1) {
            if (ready.empty()) {
                if (next >= order.size()) {
                    break;
                }
                const long long next_arrival = work[order[next]].input.arrival_time;
                if (time < next_arrival) {
                    append_gantt(gantt, std::nullopt, time, next_arrival);
                    time = next_arrival;
                }
                continue;
            }
            current = take_best(ready, work, better);
            if (work[current].first_start < 0) {
                work[current].first_start = time;
            }
            if (previous != -1 && previous != current) {
                ++switches;
            }
            previous = current;
        }

        const long long next_arrival =
            next < order.size() ? work[order[next]].input.arrival_time : kInfinity;
        const long long finish_time = time + work[current].remaining;
        const long long run_until = std::min(finish_time, next_arrival);

        append_gantt(gantt, work[current].input.id, time, run_until);
        work[current].remaining -= (run_until - time);
        time = run_until;

        if (work[current].remaining == 0) {
            work[current].completion = time;
            ++completed;
            current = -1;
            continue;
        }

        // The only reason the process stopped before completion is an arrival.
        add_arrivals();
        if (ready.empty()) {
            continue;
        }

        const int candidate_position = [&]() {
            std::size_t best_position = 0;
            for (std::size_t i = 1; i < ready.size(); ++i) {
                if (better(work[ready[i]], work[ready[best_position]])) {
                    best_position = i;
                }
            }
            return best_position;
        }();
        const int candidate = ready[candidate_position];

        bool should_preempt = false;
        if (preempt_on_strictly_better) {
            // SRTF: preempt only when the candidate has strictly less remaining time.
            should_preempt = work[candidate].remaining < work[current].remaining;
        } else {
            // Preemptive priority: preempt only when the candidate has a strictly
            // higher priority (a lower numeric value).
            should_preempt = work[candidate].input.priority < work[current].input.priority;
        }

        if (should_preempt) {
            ready.erase(ready.begin() + static_cast<std::ptrdiff_t>(candidate_position));
            ready.push_back(current);
            current = candidate;
            if (work[current].first_start < 0) {
                work[current].first_start = time;
            }
            if (previous != -1 && previous != current) {
                ++switches;
            }
            previous = current;
        }
    }

    return build_result(algorithm, quantum, work, std::move(gantt), switches);
}

ScheduleResult simulate_round_robin(
    std::vector<WorkProcess> work,
    long long quantum) {
    const auto order = arrival_order(work);
    std::deque<int> ready;
    std::vector<GanttSegment> gantt;
    std::size_t next = 0;
    long long time = 0;
    long long previous = -1;
    long long switches = 0;
    int current = -1;
    long long quantum_left = 0;
    int completed = 0;
    const int total = static_cast<int>(work.size());

    while (completed < total) {
        while (next < order.size() &&
               work[order[next]].input.arrival_time <= time) {
            ready.push_back(order[next]);
            ++next;
        }

        if (current == -1) {
            if (ready.empty()) {
                if (next >= order.size()) {
                    break;
                }
                const long long next_arrival = work[order[next]].input.arrival_time;
                if (time < next_arrival) {
                    append_gantt(gantt, std::nullopt, time, next_arrival);
                    time = next_arrival;
                }
                continue;
            }
            current = ready.front();
            ready.pop_front();
            quantum_left = quantum;
            if (work[current].first_start < 0) {
                work[current].first_start = time;
            }
            if (previous != -1 && previous != current) {
                ++switches;
            }
            previous = current;
        }

        const long long next_arrival =
            next < order.size() ? work[order[next]].input.arrival_time : kInfinity;
        const long long run_until = std::min(
            {time + work[current].remaining, time + quantum_left, next_arrival});

        append_gantt(gantt, work[current].input.id, time, run_until);
        const long long delta = run_until - time;
        work[current].remaining -= delta;
        quantum_left -= delta;
        time = run_until;

        if (work[current].remaining == 0) {
            work[current].completion = time;
            ++completed;
            current = -1;
            quantum_left = 0;
            continue;
        }

        if (quantum_left == 0) {
            // Arrivals at the quantum boundary enter the queue before the
            // expired process is placed at the back. This is deterministic and
            // matches the usual textbook Round Robin convention.
            while (next < order.size() &&
                   work[order[next]].input.arrival_time <= time) {
                ready.push_back(order[next]);
                ++next;
            }
            ready.push_back(current);
            current = -1;
            quantum_left = 0;
            continue;
        }

        // An arrival happened before the quantum expired. Round Robin does not
        // preempt on arrival, so the current process keeps the CPU.
    }

    return build_result(
        SchedulingAlgorithm::RoundRobin, quantum, work, std::move(gantt), switches);
}

}  // namespace

SchedulingAlgorithm parse_scheduling_algorithm(const std::string& name) {
    if (name == "fcfs") {
        return SchedulingAlgorithm::FirstComeFirstServed;
    }
    if (name == "sjf") {
        return SchedulingAlgorithm::ShortestJobFirst;
    }
    if (name == "srtf") {
        return SchedulingAlgorithm::ShortestRemainingTimeFirst;
    }
    if (name == "round_robin") {
        return SchedulingAlgorithm::RoundRobin;
    }
    if (name == "priority_non_preemptive") {
        return SchedulingAlgorithm::PriorityNonPreemptive;
    }
    if (name == "priority_preemptive") {
        return SchedulingAlgorithm::PriorityPreemptive;
    }
    throw ValidationError(
        "unknown_algorithm",
        "Unknown scheduling algorithm: " + name +
            ". Expected fcfs, sjf, srtf, round_robin, priority_non_preemptive or priority_preemptive.");
}

std::string scheduling_algorithm_name(SchedulingAlgorithm algorithm) {
    switch (algorithm) {
        case SchedulingAlgorithm::FirstComeFirstServed:
            return "fcfs";
        case SchedulingAlgorithm::ShortestJobFirst:
            return "sjf";
        case SchedulingAlgorithm::ShortestRemainingTimeFirst:
            return "srtf";
        case SchedulingAlgorithm::RoundRobin:
            return "round_robin";
        case SchedulingAlgorithm::PriorityNonPreemptive:
            return "priority_non_preemptive";
        case SchedulingAlgorithm::PriorityPreemptive:
            return "priority_preemptive";
    }
    return "unknown";
}

ScheduleResult simulate_schedule(
    SchedulingAlgorithm algorithm,
    const std::vector<ProcessInput>& processes,
    long long quantum) {
    validate_inputs(processes, quantum);
    auto work = make_work(processes);

    switch (algorithm) {
        case SchedulingAlgorithm::FirstComeFirstServed:
            return simulate_fcfs(std::move(work), quantum);
        case SchedulingAlgorithm::ShortestJobFirst:
            return simulate_non_preemptive(
                algorithm, std::move(work), quantum, sjf_better);
        case SchedulingAlgorithm::ShortestRemainingTimeFirst:
            return simulate_preemptive(
                algorithm, std::move(work), quantum, srtf_better, true);
        case SchedulingAlgorithm::RoundRobin:
            return simulate_round_robin(std::move(work), quantum);
        case SchedulingAlgorithm::PriorityNonPreemptive:
            return simulate_non_preemptive(
                algorithm, std::move(work), quantum, priority_better);
        case SchedulingAlgorithm::PriorityPreemptive:
            return simulate_preemptive(
                algorithm, std::move(work), quantum, priority_better, false);
    }
    throw ValidationError("unknown_algorithm", "Unsupported scheduling algorithm.");
}

}  // namespace minios
