#include "minios/virtual_memory.hpp"

#include "minios/error.hpp"

#include <deque>
#include <limits>

namespace minios {
namespace {

constexpr std::size_t kMaxReferences = 100'000;
constexpr long long kMaxPageNumber = 1'000'000'000'000LL;

int find_page(const std::vector<std::optional<long long>>& frames, long long page) {
    for (int i = 0; i < static_cast<int>(frames.size()); ++i) {
        if (frames[static_cast<std::size_t>(i)].has_value() &&
            *frames[static_cast<std::size_t>(i)] == page) {
            return i;
        }
    }
    return -1;
}

int first_free_frame(const std::vector<std::optional<long long>>& frames) {
    for (int i = 0; i < static_cast<int>(frames.size()); ++i) {
        if (!frames[static_cast<std::size_t>(i)].has_value()) {
            return i;
        }
    }
    return -1;
}

void validate_request(
    const std::string& algorithm,
    int frame_count,
    const std::vector<long long>& references) {
    if (algorithm != "fifo" && algorithm != "lru" && algorithm != "optimal") {
        throw ValidationError(
            "unknown_algorithm",
            "Unknown page replacement algorithm: " + algorithm +
                ". Expected fifo, lru or optimal.");
    }
    if (frame_count <= 0 || frame_count > 1000) {
        throw ValidationError(
            "invalid_frame_count",
            "Frame count must be between 1 and 1000.");
    }
    if (references.size() > kMaxReferences) {
        throw ValidationError(
            "too_many_references",
            "Reference string must contain at most 100000 entries.");
    }
    for (const long long page : references) {
        if (page < 0 || page > kMaxPageNumber) {
            throw ValidationError(
                "invalid_page_number",
                "Page numbers must be between 0 and 1000000000000.");
        }
    }
}

VirtualMemoryResult simulate_fifo(
    int frame_count,
    const std::vector<long long>& references) {
    VirtualMemoryResult result;
    result.algorithm = "fifo";
    result.frames = frame_count;
    result.references = references;

    std::vector<std::optional<long long>> frames(
        static_cast<std::size_t>(frame_count), std::nullopt);
    std::deque<long long> queue;

    for (std::size_t i = 0; i < references.size(); ++i) {
        const long long page = references[i];
        VirtualMemoryStep step;
        step.step = static_cast<int>(i + 1);
        step.page = page;
        step.frames_before = frames;

        int frame_index = find_page(frames, page);
        if (frame_index != -1) {
            step.hit = true;
            step.frame_index = frame_index;
            ++result.hits;
        } else {
            step.fault = true;
            ++result.faults;
            frame_index = first_free_frame(frames);
            if (frame_index == -1) {
                const long long victim = queue.front();
                queue.pop_front();
                frame_index = find_page(frames, victim);
                step.replaced_page = victim;
            }
            frames[static_cast<std::size_t>(frame_index)] = page;
            queue.push_back(page);
            step.frame_index = frame_index;
        }

        step.frames_after = frames;
        result.steps.push_back(std::move(step));
    }

    return result;
}

VirtualMemoryResult simulate_lru(
    int frame_count,
    const std::vector<long long>& references) {
    VirtualMemoryResult result;
    result.algorithm = "lru";
    result.frames = frame_count;
    result.references = references;

    std::vector<std::optional<long long>> frames(
        static_cast<std::size_t>(frame_count), std::nullopt);
    std::vector<long long> last_used(static_cast<std::size_t>(frame_count), -1);

    for (std::size_t i = 0; i < references.size(); ++i) {
        const long long page = references[i];
        VirtualMemoryStep step;
        step.step = static_cast<int>(i + 1);
        step.page = page;
        step.frames_before = frames;

        int frame_index = find_page(frames, page);
        if (frame_index != -1) {
            step.hit = true;
            step.frame_index = frame_index;
            last_used[static_cast<std::size_t>(frame_index)] = static_cast<long long>(i);
            ++result.hits;
        } else {
            step.fault = true;
            ++result.faults;
            frame_index = first_free_frame(frames);
            if (frame_index == -1) {
                frame_index = 0;
                for (int f = 1; f < frame_count; ++f) {
                    if (last_used[static_cast<std::size_t>(f)] <
                        last_used[static_cast<std::size_t>(frame_index)]) {
                        frame_index = f;
                    }
                }
                step.replaced_page = frames[static_cast<std::size_t>(frame_index)];
            }
            frames[static_cast<std::size_t>(frame_index)] = page;
            last_used[static_cast<std::size_t>(frame_index)] = static_cast<long long>(i);
            step.frame_index = frame_index;
        }

        step.frames_after = frames;
        result.steps.push_back(std::move(step));
    }

    return result;
}

VirtualMemoryResult simulate_optimal(
    int frame_count,
    const std::vector<long long>& references) {
    VirtualMemoryResult result;
    result.algorithm = "optimal";
    result.frames = frame_count;
    result.references = references;

    std::vector<std::optional<long long>> frames(
        static_cast<std::size_t>(frame_count), std::nullopt);
    const long long never = static_cast<long long>(references.size()) + 1;

    for (std::size_t i = 0; i < references.size(); ++i) {
        const long long page = references[i];
        VirtualMemoryStep step;
        step.step = static_cast<int>(i + 1);
        step.page = page;
        step.frames_before = frames;

        int frame_index = find_page(frames, page);
        if (frame_index != -1) {
            step.hit = true;
            step.frame_index = frame_index;
            ++result.hits;
        } else {
            step.fault = true;
            ++result.faults;
            frame_index = first_free_frame(frames);
            if (frame_index == -1) {
                long long farthest_next_use = -1;
                for (int f = 0; f < frame_count; ++f) {
                    long long next_use = never;
                    for (std::size_t j = i + 1; j < references.size(); ++j) {
                        if (references[j] == *frames[static_cast<std::size_t>(f)]) {
                            next_use = static_cast<long long>(j);
                            break;
                        }
                    }
                    if (next_use > farthest_next_use) {
                        farthest_next_use = next_use;
                        frame_index = f;
                    }
                }
                step.replaced_page = frames[static_cast<std::size_t>(frame_index)];
            }
            frames[static_cast<std::size_t>(frame_index)] = page;
            step.frame_index = frame_index;
        }

        step.frames_after = frames;
        result.steps.push_back(std::move(step));
    }

    return result;
}

}  // namespace

VirtualMemoryResult simulate_virtual_memory(
    const std::string& algorithm,
    int frame_count,
    const std::vector<long long>& references) {
    validate_request(algorithm, frame_count, references);

    VirtualMemoryResult result;
    if (algorithm == "fifo") {
        result = simulate_fifo(frame_count, references);
    } else if (algorithm == "lru") {
        result = simulate_lru(frame_count, references);
    } else {
        result = simulate_optimal(frame_count, references);
    }

    const long long total = static_cast<long long>(references.size());
    if (total > 0) {
        result.hit_ratio = static_cast<double>(result.hits) / static_cast<double>(total);
        result.fault_ratio = static_cast<double>(result.faults) / static_cast<double>(total);
    }
    return result;
}

}  // namespace minios
