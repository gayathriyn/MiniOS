#pragma once

#include <optional>
#include <string>

namespace minios {

struct ProcessTransitionResult {
    bool valid = false;
    std::string action;
    std::string from_state;
    std::optional<std::string> to_state;
    std::string error_code;
    std::string message;
};

/// Applies one lifecycle action to a simulated process state.
///
/// Valid states: NEW, READY, RUNNING, WAITING, TERMINATED.
/// Valid actions: admit, dispatch, preempt, block, unblock, terminate.
/// Unknown states or actions throw ValidationError. A known action that is not
/// allowed from the current state returns valid=false with error_code
/// "invalid_transition".
[[nodiscard]] ProcessTransitionResult transition_process(
    const std::string& current_state,
    const std::string& action);

}  // namespace minios
