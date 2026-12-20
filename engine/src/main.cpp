#include "minios/deadlock.hpp"
#include "minios/error.hpp"
#include "minios/memory.hpp"
#include "minios/process.hpp"
#include "minios/scheduler.hpp"
#include "minios/virtual_memory.hpp"

#include <nlohmann/json.hpp>

#include <iostream>
#include <optional>
#include <sstream>
#include <string>
#include <vector>

namespace {

using json = nlohmann::json;

json error_response(const std::string& code, const std::string& message) {
    return json{{"ok", false}, {"error", json{{"code", code}, {"message", message}}}};
}

json success_response(json data) {
    return json{{"ok", true}, {"data", std::move(data)}};
}

const json& require_field(const json& object, const char* key) {
    if (!object.is_object()) {
        throw minios::ValidationError("invalid_request", "Request must be a JSON object.");
    }
    if (!object.contains(key)) {
        throw minios::ValidationError(
            "missing_field", std::string("Missing required field: ") + key);
    }
    return object.at(key);
}

std::string get_string(
    const json& object,
    const char* key,
    bool required,
    const std::string& fallback = "") {
    if (!object.is_object()) {
        throw minios::ValidationError("invalid_request", "Expected a JSON object.");
    }
    if (!object.contains(key) || object.at(key).is_null()) {
        if (required) {
            throw minios::ValidationError(
                "missing_field", std::string("Missing required field: ") + key);
        }
        return fallback;
    }
    if (!object.at(key).is_string()) {
        throw minios::ValidationError(
            "invalid_field_type", std::string("Field '") + key + "' must be a string.");
    }
    return object.at(key).get<std::string>();
}

long long get_integer(
    const json& object,
    const char* key,
    bool required,
    long long fallback = 0) {
    if (!object.is_object()) {
        throw minios::ValidationError("invalid_request", "Expected a JSON object.");
    }
    if (!object.contains(key) || object.at(key).is_null()) {
        if (required) {
            throw minios::ValidationError(
                "missing_field", std::string("Missing required field: ") + key);
        }
        return fallback;
    }
    const auto& value = object.at(key);
    if (!value.is_number_integer()) {
        throw minios::ValidationError(
            "invalid_field_type", std::string("Field '") + key + "' must be an integer.");
    }
    try {
        return value.get<long long>();
    } catch (const json::exception&) {
        throw minios::ValidationError(
            "invalid_field_type", std::string("Field '") + key + "' is out of range.");
    }
}

std::vector<std::string> parse_string_array(
    const json& object,
    const char* key,
    std::size_t max_size = 1000) {
    const auto& array = require_field(object, key);
    if (!array.is_array()) {
        throw minios::ValidationError(
            "invalid_field_type", std::string("Field '") + key + "' must be an array.");
    }
    if (array.size() > max_size) {
        throw minios::ValidationError(
            "too_many_entries",
            std::string("Field '") + key + "' must contain at most " +
                std::to_string(max_size) + " entries.");
    }
    std::vector<std::string> values;
    values.reserve(array.size());
    for (const auto& item : array) {
        if (!item.is_string()) {
            throw minios::ValidationError(
                "invalid_field_type",
                std::string("Every entry in '") + key + "' must be a string.");
        }
        values.push_back(item.get<std::string>());
    }
    return values;
}

std::vector<long long> parse_integer_array(
    const json& object,
    const char* key,
    std::size_t max_size = 1000) {
    const auto& array = require_field(object, key);
    if (!array.is_array()) {
        throw minios::ValidationError(
            "invalid_field_type", std::string("Field '") + key + "' must be an array.");
    }
    if (array.size() > max_size) {
        throw minios::ValidationError(
            "too_many_entries",
            std::string("Field '") + key + "' must contain at most " +
                std::to_string(max_size) + " entries.");
    }
    std::vector<long long> values;
    values.reserve(array.size());
    for (const auto& item : array) {
        if (!item.is_number_integer()) {
            throw minios::ValidationError(
                "invalid_field_type",
                std::string("Every entry in '") + key + "' must be an integer.");
        }
        try {
            values.push_back(item.get<long long>());
        } catch (const json::exception&) {
            throw minios::ValidationError(
                "invalid_field_type",
                std::string("An entry in '") + key + "' is out of range.");
        }
    }
    return values;
}

std::vector<std::vector<long long>> parse_matrix(
    const json& object,
    const char* key,
    std::size_t max_rows = 1000,
    std::size_t max_columns = 1000) {
    const auto& matrix = require_field(object, key);
    if (!matrix.is_array()) {
        throw minios::ValidationError(
            "invalid_field_type", std::string("Field '") + key + "' must be an array of arrays.");
    }
    if (matrix.size() > max_rows) {
        throw minios::ValidationError(
            "too_many_entries",
            std::string("Field '") + key + "' has too many rows.");
    }
    std::vector<std::vector<long long>> values;
    values.reserve(matrix.size());
    for (const auto& row : matrix) {
        if (!row.is_array()) {
            throw minios::ValidationError(
                "invalid_field_type",
                std::string("Every row in '") + key + "' must be an array.");
        }
        if (row.size() > max_columns) {
            throw minios::ValidationError(
                "too_many_entries",
                std::string("A row in '") + key + "' has too many columns.");
        }
        std::vector<long long> parsed_row;
        parsed_row.reserve(row.size());
        for (const auto& item : row) {
            if (!item.is_number_integer()) {
                throw minios::ValidationError(
                    "invalid_field_type",
                    std::string("Every value in '") + key + "' must be an integer.");
            }
            try {
                parsed_row.push_back(item.get<long long>());
            } catch (const json::exception&) {
                throw minios::ValidationError(
                    "invalid_field_type",
                    std::string("A value in '") + key + "' is out of range.");
            }
        }
        values.push_back(std::move(parsed_row));
    }
    return values;
}

std::vector<minios::ProcessInput> parse_processes(const json& request) {
    const auto& array = require_field(request, "processes");
    if (!array.is_array()) {
        throw minios::ValidationError("invalid_field_type", "Field 'processes' must be an array.");
    }
    if (array.size() > 1000) {
        throw minios::ValidationError(
            "too_many_processes", "At most 1000 processes are allowed.");
    }
    std::vector<minios::ProcessInput> processes;
    processes.reserve(array.size());
    for (const auto& item : array) {
        if (!item.is_object()) {
            throw minios::ValidationError(
                "invalid_field_type", "Every process must be a JSON object.");
        }
        minios::ProcessInput process;
        process.id = get_string(item, "id", true);
        process.arrival_time = get_integer(item, "arrival_time", true);
        process.burst_time = get_integer(item, "burst_time", true);
        process.priority = get_integer(item, "priority", false, 0);
        processes.push_back(std::move(process));
    }
    return processes;
}

std::vector<minios::MemoryBlock> parse_blocks(const json& request) {
    const auto& array = require_field(request, "blocks");
    if (!array.is_array()) {
        throw minios::ValidationError("invalid_field_type", "Field 'blocks' must be an array.");
    }
    if (array.size() > 100000) {
        throw minios::ValidationError("too_many_entries", "At most 100000 memory blocks are allowed.");
    }
    std::vector<minios::MemoryBlock> blocks;
    blocks.reserve(array.size());
    for (const auto& item : array) {
        if (!item.is_object()) {
            throw minios::ValidationError(
                "invalid_field_type", "Every memory block must be a JSON object.");
        }
        minios::MemoryBlock block;
        block.start = get_integer(item, "start", true);
        block.size = get_integer(item, "size", true);
        if (item.contains("process_id") && !item.at("process_id").is_null()) {
            if (!item.at("process_id").is_string()) {
                throw minios::ValidationError(
                    "invalid_field_type", "Block process_id must be a string or null.");
            }
            block.process_id = item.at("process_id").get<std::string>();
        }
        block.requested_size = get_integer(item, "requested_size", false, 0);
        blocks.push_back(std::move(block));
    }
    return blocks;
}

json to_json(const minios::ProcessResult& process) {
    return json{
        {"id", process.id},
        {"arrival_time", process.arrival_time},
        {"burst_time", process.burst_time},
        {"priority", process.priority},
        {"remaining_time", process.remaining_time},
        {"completion_time", process.completion_time},
        {"waiting_time", process.waiting_time},
        {"turnaround_time", process.turnaround_time},
        {"response_time", process.response_time},
    };
}

json to_json(const minios::GanttSegment& segment) {
    return json{
        {"process_id", segment.process_id.has_value() ? json(*segment.process_id) : json(nullptr)},
        {"start", segment.start},
        {"end", segment.end},
    };
}

json to_json(const minios::ScheduleMetrics& metrics) {
    return json{
        {"average_waiting_time", metrics.average_waiting_time},
        {"average_turnaround_time", metrics.average_turnaround_time},
        {"average_response_time", metrics.average_response_time},
        {"cpu_utilization", metrics.cpu_utilization},
        {"throughput", metrics.throughput},
        {"context_switches", metrics.context_switches},
        {"total_time", metrics.total_time},
        {"busy_time", metrics.busy_time},
        {"idle_time", metrics.idle_time},
    };
}

json to_json(const minios::ScheduleResult& result) {
    json processes = json::array();
    for (const auto& process : result.processes) {
        processes.push_back(to_json(process));
    }
    json gantt = json::array();
    for (const auto& segment : result.gantt) {
        gantt.push_back(to_json(segment));
    }
    return json{
        {"algorithm", result.algorithm},
        {"quantum", result.quantum},
        {"processes", processes},
        {"gantt", gantt},
        {"metrics", to_json(result.metrics)},
    };
}

json to_json(const minios::MemoryBlock& block) {
    return json{
        {"start", block.start},
        {"size", block.size},
        {"process_id", block.process_id.has_value() ? json(*block.process_id) : json(nullptr)},
        {"requested_size", block.requested_size},
    };
}

json to_json(const minios::MemoryState& state) {
    json blocks = json::array();
    for (const auto& block : state.blocks) {
        blocks.push_back(to_json(block));
    }
    return json{
        {"total_size", state.total_size},
        {"allocation_unit", state.allocation_unit},
        {"blocks", blocks},
    };
}

json to_json(const minios::MemoryMetrics& metrics) {
    return json{
        {"allocated", metrics.allocated},
        {"free", metrics.free},
        {"internal_fragmentation", metrics.internal_fragmentation},
        {"external_fragmentation", metrics.external_fragmentation},
        {"largest_free_block", metrics.largest_free_block},
        {"free_block_count", metrics.free_block_count},
        {"allocated_block_count", metrics.allocated_block_count},
        {"utilization", metrics.utilization},
    };
}

json to_json(const minios::MemoryOperationResult& result) {
    return json{
        {"success", result.success},
        {"error_code", result.error_code},
        {"message", result.message},
        {"state", to_json(result.state)},
        {"metrics", to_json(result.metrics)},
        {"allocation", result.allocation.has_value() ? to_json(*result.allocation) : json(nullptr)},
        {"released_size", result.released_size},
    };
}

json frames_to_json(const std::vector<std::optional<long long>>& frames) {
    json array = json::array();
    for (const auto& frame : frames) {
        array.push_back(frame.has_value() ? json(*frame) : json(nullptr));
    }
    return array;
}

json to_json(const minios::VirtualMemoryStep& step) {
    return json{
        {"step", step.step},
        {"page", step.page},
        {"hit", step.hit},
        {"fault", step.fault},
        {"replaced_page", step.replaced_page.has_value() ? json(*step.replaced_page) : json(nullptr)},
        {"frame_index", step.frame_index},
        {"frames_before", frames_to_json(step.frames_before)},
        {"frames_after", frames_to_json(step.frames_after)},
    };
}

json to_json(const minios::VirtualMemoryResult& result) {
    json steps = json::array();
    for (const auto& step : result.steps) {
        steps.push_back(to_json(step));
    }
    return json{
        {"algorithm", result.algorithm},
        {"frames", result.frames},
        {"references", result.references},
        {"steps", steps},
        {"hits", result.hits},
        {"faults", result.faults},
        {"hit_ratio", result.hit_ratio},
        {"fault_ratio", result.fault_ratio},
    };
}

json to_json(const minios::ProcessTransitionResult& result) {
    return json{
        {"valid", result.valid},
        {"action", result.action},
        {"from_state", result.from_state},
        {"to_state", result.to_state.has_value() ? json(*result.to_state) : json(nullptr)},
        {"error_code", result.error_code},
        {"message", result.message},
    };
}

json to_json(const minios::DeadlockGraphEdge& edge) {
    return json{
        {"from", edge.from},
        {"to", edge.to},
        {"type", edge.type},
        {"units", edge.units},
    };
}

json to_json(const minios::DetectionStep& step) {
    return json{
        {"step", step.step},
        {"process", step.process},
        {"work_before", step.work_before},
        {"work_after", step.work_after},
        {"request", step.request},
        {"allocation", step.allocation},
    };
}

json to_json(const minios::DeadlockDetectionResult& result) {
    json edges = json::array();
    for (const auto& edge : result.graph_edges) {
        edges.push_back(to_json(edge));
    }
    json trace = json::array();
    for (const auto& step : result.work_trace) {
        trace.push_back(to_json(step));
    }
    json cycles = json::array();
    for (const auto& cycle : result.cycles) {
        cycles.push_back(cycle);
    }
    return json{
        {"deadlocked", result.deadlocked},
        {"deadlocked_processes", result.deadlocked_processes},
        {"completed_sequence", result.completed_sequence},
        {"work_trace", trace},
        {"graph_edges", edges},
        {"cycles", cycles},
        {"explanation", result.explanation},
    };
}

json to_json(const minios::BankerStep& step) {
    return json{
        {"step", step.step},
        {"process", step.process},
        {"work_before", step.work_before},
        {"work_after", step.work_after},
        {"need", step.need},
    };
}

json to_json(const minios::BankersResult& result) {
    json trace = json::array();
    for (const auto& step : result.work_trace) {
        trace.push_back(to_json(step));
    }
    return json{
        {"safe", result.safe},
        {"safe_sequence", result.safe_sequence},
        {"need", result.need},
        {"work_trace", trace},
        {"unfinished_processes", result.unfinished_processes},
        {"explanation", result.explanation},
    };
}

json handle_schedule(const json& request) {
    const std::string algorithm_name = get_string(request, "algorithm", true);
    const auto algorithm = minios::parse_scheduling_algorithm(algorithm_name);
    const auto processes = parse_processes(request);
    const long long quantum = get_integer(request, "quantum", false, 2);
    return to_json(minios::simulate_schedule(algorithm, processes, quantum));
}

json handle_compare_schedule(const json& request) {
    const auto algorithms = parse_string_array(request, "algorithms");
    if (algorithms.empty()) {
        throw minios::ValidationError(
            "invalid_algorithms", "At least one scheduling algorithm is required.");
    }
    const auto processes = parse_processes(request);
    const long long quantum = get_integer(request, "quantum", false, 2);

    json results = json::array();
    for (const auto& name : algorithms) {
        const auto algorithm = minios::parse_scheduling_algorithm(name);
        results.push_back(to_json(minios::simulate_schedule(algorithm, processes, quantum)));
    }
    return json{{"results", results}};
}

json handle_memory(const json& request) {
    const long long total_size = get_integer(request, "total_size", true);
    const long long allocation_unit = get_integer(request, "allocation_unit", false, 1);

    const auto& operation = require_field(request, "operation");
    if (!operation.is_object()) {
        throw minios::ValidationError("invalid_field_type", "Field 'operation' must be an object.");
    }
    const std::string type = get_string(operation, "type", true);

    if (type == "init") {
        minios::MemoryOperationResult result;
        result.success = true;
        result.message = "Memory pool initialized.";
        result.state = minios::init_memory(total_size, allocation_unit);
        result.metrics = minios::compute_memory_metrics(result.state);
        return to_json(result);
    }

    minios::MemoryState state;
    state.total_size = total_size;
    state.allocation_unit = allocation_unit;
    state.blocks = parse_blocks(request);

    if (type == "allocate") {
        const std::string process_id = get_string(operation, "process_id", true);
        const long long size = get_integer(operation, "size", true);
        const std::string strategy = get_string(operation, "strategy", true);
        return to_json(minios::allocate_memory(state, process_id, size, strategy));
    }
    if (type == "release") {
        const std::string process_id = get_string(operation, "process_id", true);
        return to_json(minios::release_memory(state, process_id));
    }
    if (type == "snapshot") {
        return to_json(minios::snapshot_memory(state));
    }
    throw minios::ValidationError(
        "unknown_operation",
        "Unknown memory operation: " + type + ". Expected init, allocate, release or snapshot.");
}

json handle_virtual_memory(const json& request) {
    const std::string algorithm = get_string(request, "algorithm", true);
    const long long frames_value = get_integer(request, "frames", true);
    if (frames_value < -2147483648LL || frames_value > 2147483647LL) {
        throw minios::ValidationError("invalid_frame_count", "Frame count is out of range.");
    }
    const auto references = parse_integer_array(request, "references", 100000);
    return to_json(minios::simulate_virtual_memory(
        algorithm, static_cast<int>(frames_value), references));
}

json handle_process(const json& request) {
    const std::string operation = get_string(request, "operation", false, "transition");
    if (operation == "create") {
        minios::ProcessTransitionResult result;
        result.valid = true;
        result.action = "create";
        result.from_state = "";
        result.to_state = "NEW";
        result.message = "Process created in NEW state.";
        return to_json(result);
    }
    if (operation == "transition") {
        const std::string current_state = get_string(request, "current_state", true);
        const std::string action = get_string(request, "action", true);
        return to_json(minios::transition_process(current_state, action));
    }
    throw minios::ValidationError(
        "unknown_operation",
        "Unknown process operation: " + operation + ". Expected create or transition.");
}

json handle_deadlock(const json& request) {
    const std::string mode = get_string(request, "mode", true);
    if (mode != "detect" && mode != "bankers") {
        throw minios::ValidationError(
            "unknown_mode", "Unknown deadlock mode: " + mode + ". Expected detect or bankers.");
    }

    minios::DeadlockInput input;
    input.processes = parse_string_array(request, "processes");
    input.resources = parse_string_array(request, "resources");
    input.allocation = parse_matrix(request, "allocation");
    input.available = parse_integer_array(request, "available");

    if (mode == "detect") {
        input.request = parse_matrix(request, "request");
        return to_json(minios::detect_deadlock(input));
    }
    input.maximum = parse_matrix(request, "maximum");
    return to_json(minios::bankers_algorithm(input));
}

json dispatch(const json& request) {
    if (!request.is_object()) {
        throw minios::ValidationError("invalid_request", "Request must be a JSON object.");
    }
    const std::string command = get_string(request, "command", true);

    if (command == "health") {
        return json{
            {"engine", "minios-engine"},
            {"version", "1.0.0"},
            {"protocol_version", 1},
            {"commands", json::array({"health", "schedule", "compare_schedule", "memory",
                                      "virtual_memory", "process", "deadlock"})},
        };
    }
    if (command == "schedule") {
        return handle_schedule(request);
    }
    if (command == "compare_schedule") {
        return handle_compare_schedule(request);
    }
    if (command == "memory") {
        return handle_memory(request);
    }
    if (command == "virtual_memory") {
        return handle_virtual_memory(request);
    }
    if (command == "process") {
        return handle_process(request);
    }
    if (command == "deadlock") {
        return handle_deadlock(request);
    }
    throw minios::ValidationError("unknown_command", "Unknown command: " + command);
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    std::ostringstream input;
    input << std::cin.rdbuf();
    const std::string raw = input.str();

    json request;
    try {
        request = json::parse(raw);
    } catch (const json::exception& error) {
        std::cout << error_response("invalid_json", error.what()).dump() << '\n';
        return 0;
    }

    try {
        const json data = dispatch(request);
        std::cout << success_response(data).dump() << '\n';
        return 0;
    } catch (const minios::ValidationError& error) {
        std::cout << error_response(error.code(), error.what()).dump() << '\n';
        return 0;
    } catch (const json::exception& error) {
        std::cout << error_response("invalid_request", error.what()).dump() << '\n';
        return 0;
    } catch (const std::exception& error) {
        std::cout << error_response("internal_error", error.what()).dump() << '\n';
        return 1;
    }
}
