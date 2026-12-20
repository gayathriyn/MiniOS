#include "minios/process.hpp"

#include "minios/error.hpp"

#include <optional>
#include <string>

namespace minios {
namespace {

bool is_valid_state(const std::string& state) {
    return state == "NEW" || state == "READY" || state == "RUNNING" ||
           state == "WAITING" || state == "TERMINATED";
}

bool is_valid_action(const std::string& action) {
    return action == "admit" || action == "dispatch" || action == "preempt" ||
           action == "block" || action == "unblock" || action == "terminate";
}

std::optional<std::string> target_state(
    const std::string& current_state,
    const std::string& action) {
    if (action == "admit" && current_state == "NEW") {
        return "READY";
    }
    if (action == "dispatch" && current_state == "READY") {
        return "RUNNING";
    }
    if (action == "preempt" && current_state == "RUNNING") {
        return "READY";
    }
    if (action == "block" && current_state == "RUNNING") {
        return "WAITING";
    }
    if (action == "unblock" && current_state == "WAITING") {
        return "READY";
    }
    if (action == "terminate" && current_state == "RUNNING") {
        return "TERMINATED";
    }
    return std::nullopt;
}

}  // namespace

ProcessTransitionResult transition_process(
    const std::string& current_state,
    const std::string& action) {
    if (!is_valid_state(current_state)) {
        throw ValidationError(
            "invalid_state",
            "Unknown process state: " + current_state +
                ". Expected NEW, READY, RUNNING, WAITING or TERMINATED.");
    }
    if (!is_valid_action(action)) {
        throw ValidationError(
            "invalid_action",
            "Unknown process action: " + action +
                ". Expected admit, dispatch, preempt, block, unblock or terminate.");
    }

    ProcessTransitionResult result;
    result.action = action;
    result.from_state = current_state;

    const auto target = target_state(current_state, action);
    if (!target.has_value()) {
        result.valid = false;
        result.error_code = "invalid_transition";
        result.message = "Action '" + action + "' is not allowed from state " +
                         current_state + ".";
        return result;
    }

    result.valid = true;
    result.to_state = *target;
    result.message = "Process moved from " + current_state + " to " + *target + ".";
    return result;
}

}  // namespace minios
