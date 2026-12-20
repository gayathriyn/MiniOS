#pragma once

#include <optional>
#include <string>
#include <vector>

namespace minios {

struct VirtualMemoryStep {
    int step = 0;  // 1-based reference index.
    long long page = 0;
    bool hit = false;
    bool fault = false;
    std::optional<long long> replaced_page;
    int frame_index = -1;
    std::vector<std::optional<long long>> frames_before;
    std::vector<std::optional<long long>> frames_after;
};

struct VirtualMemoryResult {
    std::string algorithm;
    int frames = 0;
    std::vector<long long> references;
    std::vector<VirtualMemoryStep> steps;
    long long hits = 0;
    long long faults = 0;
    double hit_ratio = 0.0;
    double fault_ratio = 0.0;
};

/// Simulates FIFO, LRU or Optimal page replacement. An empty reference string
/// is valid and produces zero hits, zero faults and empty ratios.
[[nodiscard]] VirtualMemoryResult simulate_virtual_memory(
    const std::string& algorithm,
    int frame_count,
    const std::vector<long long>& references);

}  // namespace minios
