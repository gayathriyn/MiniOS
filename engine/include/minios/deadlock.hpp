#pragma once

#include <string>
#include <vector>

namespace minios {

struct DeadlockInput {
    std::vector<std::string> processes;
    std::vector<std::string> resources;
    std::vector<std::vector<long long>> allocation;
    std::vector<std::vector<long long>> request;   // Used by detection.
    std::vector<std::vector<long long>> maximum;   // Used by Banker's algorithm.
    std::vector<long long> available;
};

struct DeadlockGraphEdge {
    std::string from;
    std::string to;
    std::string type;  // "allocation" (resource -> process) or "request" (process -> resource).
    long long units = 0;
};

struct DetectionStep {
    int step = 0;
    std::string process;
    std::vector<long long> work_before;
    std::vector<long long> work_after;
    std::vector<long long> request;
    std::vector<long long> allocation;
};

struct DeadlockDetectionResult {
    bool deadlocked = false;
    std::vector<std::string> deadlocked_processes;
    std::vector<std::string> completed_sequence;
    std::vector<DetectionStep> work_trace;
    std::vector<DeadlockGraphEdge> graph_edges;
    std::vector<std::vector<std::string>> cycles;
    std::string explanation;
};

struct BankerStep {
    int step = 0;
    std::string process;
    std::vector<long long> work_before;
    std::vector<long long> work_after;
    std::vector<long long> need;
};

struct BankersResult {
    bool safe = false;
    std::vector<std::string> safe_sequence;
    std::vector<std::vector<long long>> need;
    std::vector<BankerStep> work_trace;
    std::vector<std::string> unfinished_processes;
    std::string explanation;
};

/// Resource-allocation-graph deadlock detection for multiple resource units.
/// A process is considered able to finish when its remaining request vector is
/// less than or equal to the current work vector. Unfinished processes are
/// reported as deadlocked.
[[nodiscard]] DeadlockDetectionResult detect_deadlock(const DeadlockInput& input);

/// Banker's safety algorithm. An unsafe state is not proof of a deadlock; it
/// only means that no completion order can be guaranteed from this state.
[[nodiscard]] BankersResult bankers_algorithm(const DeadlockInput& input);

}  // namespace minios
