#include "minios/deadlock.hpp"

#include "minios/error.hpp"

#include <algorithm>
#include <functional>
#include <limits>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>

namespace minios {
namespace {

constexpr long long kMaxResourceUnits = 1'000'000'000'000LL;
constexpr std::size_t kMaxReportedCycles = 100;
constexpr std::size_t kMaxCycleSearchVisits = 200'000;

void validate_names(const std::vector<std::string>& names, const std::string& kind) {
    std::unordered_set<std::string> seen;
    for (const auto& name : names) {
        if (name.empty() || name.size() > 64) {
            throw ValidationError(
                "invalid_" + kind + "_name",
                "Each " + kind + " name must be between 1 and 64 characters.");
        }
        if (!seen.insert(name).second) {
            throw ValidationError(
                "duplicate_" + kind + "_name",
                "Duplicate " + kind + " name: " + name);
        }
    }
}

void validate_matrix(
    const std::vector<std::vector<long long>>& matrix,
    std::size_t rows,
    std::size_t columns,
    const std::string& name) {
    if (matrix.size() != rows) {
        throw ValidationError(
            "invalid_matrix_dimensions",
            "Matrix '" + name + "' must have " + std::to_string(rows) + " rows.");
    }
    for (std::size_t i = 0; i < rows; ++i) {
        if (matrix[i].size() != columns) {
            throw ValidationError(
                "invalid_matrix_dimensions",
                "Matrix '" + name + "' row " + std::to_string(i) + " must have " +
                    std::to_string(columns) + " columns.");
        }
        for (const long long value : matrix[i]) {
            if (value < 0 || value > kMaxResourceUnits) {
                throw ValidationError(
                    "invalid_matrix_value",
                    "Matrix '" + name + "' values must be between 0 and 1000000000000.");
            }
        }
    }
}

void validate_available(const std::vector<long long>& available, std::size_t columns) {
    if (available.size() != columns) {
        throw ValidationError(
            "invalid_matrix_dimensions",
            "Available vector must have " + std::to_string(columns) + " entries.");
    }
    for (const long long value : available) {
        if (value < 0 || value > kMaxResourceUnits) {
            throw ValidationError(
                "invalid_matrix_value",
                "Available resource values must be between 0 and 1000000000000.");
        }
    }
}

void validate_common(const DeadlockInput& input) {
    validate_names(input.processes, "process");
    validate_names(input.resources, "resource");
    validate_matrix(
        input.allocation, input.processes.size(), input.resources.size(), "allocation");
    validate_available(input.available, input.resources.size());
}

void validate_detection_input(const DeadlockInput& input) {
    validate_common(input);
    validate_matrix(
        input.request, input.processes.size(), input.resources.size(), "request");
}

void validate_bankers_input(const DeadlockInput& input) {
    validate_common(input);
    validate_matrix(
        input.maximum, input.processes.size(), input.resources.size(), "maximum");
    for (std::size_t i = 0; i < input.processes.size(); ++i) {
        for (std::size_t j = 0; j < input.resources.size(); ++j) {
            if (input.allocation[i][j] > input.maximum[i][j]) {
                throw ValidationError(
                    "allocation_exceeds_maximum",
                    "Process " + input.processes[i] + " has allocation greater than maximum for resource " +
                        input.resources[j] + ".");
            }
        }
    }
}

std::vector<DeadlockGraphEdge> build_graph_edges(const DeadlockInput& input) {
    std::vector<DeadlockGraphEdge> edges;
    for (std::size_t i = 0; i < input.processes.size(); ++i) {
        for (std::size_t j = 0; j < input.resources.size(); ++j) {
            if (input.allocation[i][j] > 0) {
                edges.push_back(DeadlockGraphEdge{
                    input.resources[j],
                    input.processes[i],
                    "allocation",
                    input.allocation[i][j]});
            }
            if (input.request[i][j] > 0) {
                edges.push_back(DeadlockGraphEdge{
                    input.processes[i],
                    input.resources[j],
                    "request",
                    input.request[i][j]});
            }
        }
    }
    return edges;
}

std::string canonical_cycle_key(const std::vector<std::string>& cycle) {
    if (cycle.size() <= 1) {
        return {};
    }
    std::vector<std::string> nodes(cycle.begin(), cycle.end() - 1);
    const auto smallest = std::min_element(nodes.begin(), nodes.end());
    std::rotate(nodes.begin(), smallest, nodes.end());
    std::string key;
    for (const auto& node : nodes) {
        key += node;
        key += "->";
    }
    return key;
}

std::vector<std::vector<std::string>> find_cycles(const DeadlockInput& input) {
    std::unordered_map<std::string, std::vector<std::string>> adjacency;
    std::vector<std::string> nodes;
    nodes.reserve(input.processes.size() + input.resources.size());

    for (const auto& process : input.processes) {
        const std::string node = "P:" + process;
        nodes.push_back(node);
        adjacency[node];
    }
    for (const auto& resource : input.resources) {
        const std::string node = "R:" + resource;
        nodes.push_back(node);
        adjacency[node];
    }

    for (std::size_t i = 0; i < input.processes.size(); ++i) {
        for (std::size_t j = 0; j < input.resources.size(); ++j) {
            const std::string process_node = "P:" + input.processes[i];
            const std::string resource_node = "R:" + input.resources[j];
            if (input.allocation[i][j] > 0) {
                adjacency[resource_node].push_back(process_node);
            }
            if (input.request[i][j] > 0) {
                adjacency[process_node].push_back(resource_node);
            }
        }
    }
    for (auto& [node, neighbours] : adjacency) {
        std::sort(neighbours.begin(), neighbours.end());
        neighbours.erase(std::unique(neighbours.begin(), neighbours.end()), neighbours.end());
    }

    std::vector<std::vector<std::string>> cycles;
    std::unordered_set<std::string> seen_cycles;
    std::vector<std::string> path;
    std::unordered_set<std::string> in_path;
    std::size_t visits = 0;

    std::function<void(const std::string&)> dfs = [&](const std::string& node) {
        if (cycles.size() >= kMaxReportedCycles || visits >= kMaxCycleSearchVisits) {
            return;
        }
        ++visits;
        path.push_back(node);
        in_path.insert(node);

        for (const auto& next : adjacency[node]) {
            if (cycles.size() >= kMaxReportedCycles || visits >= kMaxCycleSearchVisits) {
                break;
            }
            if (in_path.count(next) > 0) {
                const auto start = std::find(path.begin(), path.end(), next);
                std::vector<std::string> cycle(start, path.end());
                cycle.push_back(next);
                const std::string key = canonical_cycle_key(cycle);
                if (!key.empty() && seen_cycles.insert(key).second) {
                    cycles.push_back(std::move(cycle));
                }
            } else {
                dfs(next);
            }
        }

        path.pop_back();
        in_path.erase(node);
    };

    for (const auto& node : nodes) {
        if (cycles.size() >= kMaxReportedCycles || visits >= kMaxCycleSearchVisits) {
            break;
        }
        if (in_path.count(node) == 0) {
            dfs(node);
        }
    }
    return cycles;
}

std::string join_names(const std::vector<std::string>& names, const std::string& separator) {
    std::ostringstream stream;
    for (std::size_t i = 0; i < names.size(); ++i) {
        if (i > 0) {
            stream << separator;
        }
        stream << names[i];
    }
    return stream.str();
}

}  // namespace

DeadlockDetectionResult detect_deadlock(const DeadlockInput& input) {
    validate_detection_input(input);

    const std::size_t process_count = input.processes.size();
    const std::size_t resource_count = input.resources.size();

    DeadlockDetectionResult result;
    std::vector<long long> work = input.available;
    std::vector<bool> finished(process_count, false);

    bool progress = true;
    while (progress) {
        progress = false;
        for (std::size_t i = 0; i < process_count; ++i) {
            if (finished[i]) {
                continue;
            }
            bool can_finish = true;
            for (std::size_t j = 0; j < resource_count; ++j) {
                if (input.request[i][j] > work[j]) {
                    can_finish = false;
                    break;
                }
            }
            if (!can_finish) {
                continue;
            }

            DetectionStep step;
            step.step = static_cast<int>(result.work_trace.size() + 1);
            step.process = input.processes[i];
            step.work_before = work;
            step.request = input.request[i];
            step.allocation = input.allocation[i];
            for (std::size_t j = 0; j < resource_count; ++j) {
                work[j] += input.allocation[i][j];
            }
            step.work_after = work;
            result.work_trace.push_back(std::move(step));
            result.completed_sequence.push_back(input.processes[i]);
            finished[i] = true;
            progress = true;
        }
    }

    for (std::size_t i = 0; i < process_count; ++i) {
        if (!finished[i]) {
            result.deadlocked_processes.push_back(input.processes[i]);
        }
    }

    result.deadlocked = !result.deadlocked_processes.empty();
    result.graph_edges = build_graph_edges(input);
    result.cycles = find_cycles(input);

    if (process_count == 0) {
        result.explanation = "No deadlock detected. There are no processes to analyze.";
    } else if (result.deadlocked) {
        result.explanation =
            "Deadlock detected. These processes cannot finish with the current available resources and pending requests: " +
            join_names(result.deadlocked_processes, ", ") +
            ". Cycles in the resource allocation graph are shown for diagnosis; with multiple resource units, the detection algorithm is authoritative.";
    } else {
        result.explanation =
            "No deadlock detected. Every process can finish in this order: " +
            join_names(result.completed_sequence, " -> ") + ".";
    }
    return result;
}

BankersResult bankers_algorithm(const DeadlockInput& input) {
    validate_bankers_input(input);

    const std::size_t process_count = input.processes.size();
    const std::size_t resource_count = input.resources.size();

    BankersResult result;
    result.need.assign(process_count, std::vector<long long>(resource_count, 0));
    for (std::size_t i = 0; i < process_count; ++i) {
        for (std::size_t j = 0; j < resource_count; ++j) {
            result.need[i][j] = input.maximum[i][j] - input.allocation[i][j];
        }
    }

    std::vector<long long> work = input.available;
    std::vector<bool> finished(process_count, false);

    while (true) {
        int chosen = -1;
        for (std::size_t i = 0; i < process_count; ++i) {
            if (finished[i]) {
                continue;
            }
            bool can_finish = true;
            for (std::size_t j = 0; j < resource_count; ++j) {
                if (result.need[i][j] > work[j]) {
                    can_finish = false;
                    break;
                }
            }
            if (can_finish) {
                chosen = static_cast<int>(i);
                break;
            }
        }
        if (chosen == -1) {
            break;
        }

        const std::size_t index = static_cast<std::size_t>(chosen);
        BankerStep step;
        step.step = static_cast<int>(result.work_trace.size() + 1);
        step.process = input.processes[index];
        step.work_before = work;
        step.need = result.need[index];
        for (std::size_t j = 0; j < resource_count; ++j) {
            work[j] += input.allocation[index][j];
        }
        step.work_after = work;
        result.work_trace.push_back(std::move(step));
        result.safe_sequence.push_back(input.processes[index]);
        finished[index] = true;
    }

    result.safe = std::all_of(finished.begin(), finished.end(), [](bool value) { return value; });
    for (std::size_t i = 0; i < process_count; ++i) {
        if (!finished[i]) {
            result.unfinished_processes.push_back(input.processes[i]);
        }
    }

    if (process_count == 0) {
        result.explanation = "Safe state. There are no processes to schedule.";
    } else if (result.safe) {
        result.explanation =
            "Safe state. A completion order exists: " +
            join_names(result.safe_sequence, " -> ") +
            ". Each process can obtain its remaining need from currently available resources plus resources released by earlier processes.";
    } else {
        result.explanation =
            "Unsafe state. No completion order can be guaranteed from the current available resources and remaining needs. Unsafe does not by itself prove a deadlock; it means the state cannot guarantee that every process will finish.";
    }
    return result;
}

}  // namespace minios
