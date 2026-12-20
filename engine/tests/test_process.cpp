#include "minios/error.hpp"
#include "minios/process.hpp"

#include <gtest/gtest.h>

#include <functional>
#include <string>
#include <vector>

namespace {

using minios::ProcessTransitionResult;
using minios::ValidationError;

void expect_validation_error(const std::function<void()>& action, const std::string& code) {
    try {
        action();
        FAIL() << "Expected ValidationError with code " << code;
    } catch (const ValidationError& error) {
        EXPECT_EQ(error.code(), code);
    }
}

void expect_valid(
    const std::string& state,
    const std::string& action,
    const std::string& expected_state) {
    const auto result = minios::transition_process(state, action);
    EXPECT_TRUE(result.valid) << state << " --" << action << "-->";
    EXPECT_EQ(result.from_state, state);
    EXPECT_EQ(result.action, action);
    ASSERT_TRUE(result.to_state.has_value());
    EXPECT_EQ(*result.to_state, expected_state);
    EXPECT_TRUE(result.error_code.empty());
    EXPECT_FALSE(result.message.empty());
}

void expect_invalid(const std::string& state, const std::string& action) {
    const auto result = minios::transition_process(state, action);
    EXPECT_FALSE(result.valid) << state << " --" << action << "-->";
    EXPECT_EQ(result.from_state, state);
    EXPECT_EQ(result.action, action);
    EXPECT_FALSE(result.to_state.has_value());
    EXPECT_EQ(result.error_code, "invalid_transition");
    EXPECT_FALSE(result.message.empty());
}

TEST(ProcessStateMachine, AcceptsEveryValidTransition) {
    expect_valid("NEW", "admit", "READY");
    expect_valid("READY", "dispatch", "RUNNING");
    expect_valid("RUNNING", "preempt", "READY");
    expect_valid("RUNNING", "block", "WAITING");
    expect_valid("WAITING", "unblock", "READY");
    expect_valid("RUNNING", "terminate", "TERMINATED");
}

TEST(ProcessStateMachine, RejectsInvalidTransitionsFromNew) {
    expect_invalid("NEW", "dispatch");
    expect_invalid("NEW", "preempt");
    expect_invalid("NEW", "block");
    expect_invalid("NEW", "unblock");
    expect_invalid("NEW", "terminate");
}

TEST(ProcessStateMachine, RejectsInvalidTransitionsFromReady) {
    expect_invalid("READY", "admit");
    expect_invalid("READY", "preempt");
    expect_invalid("READY", "block");
    expect_invalid("READY", "unblock");
    expect_invalid("READY", "terminate");
}

TEST(ProcessStateMachine, RejectsInvalidTransitionsFromRunning) {
    expect_invalid("RUNNING", "admit");
    expect_invalid("RUNNING", "dispatch");
    expect_invalid("RUNNING", "unblock");
}

TEST(ProcessStateMachine, RejectsInvalidTransitionsFromWaiting) {
    expect_invalid("WAITING", "admit");
    expect_invalid("WAITING", "dispatch");
    expect_invalid("WAITING", "preempt");
    expect_invalid("WAITING", "block");
    expect_invalid("WAITING", "terminate");
}

TEST(ProcessStateMachine, RejectsEveryActionFromTerminated) {
    for (const std::string& action :
         {"admit", "dispatch", "preempt", "block", "unblock", "terminate"}) {
        expect_invalid("TERMINATED", action);
    }
}

TEST(ProcessStateMachine, WalksACompleteLifecycle) {
    std::string state = "NEW";
    const std::vector<std::pair<std::string, std::string>> steps = {
        {"admit", "READY"},
        {"dispatch", "RUNNING"},
        {"block", "WAITING"},
        {"unblock", "READY"},
        {"dispatch", "RUNNING"},
        {"preempt", "READY"},
        {"dispatch", "RUNNING"},
        {"terminate", "TERMINATED"},
    };
    for (const auto& [action, expected] : steps) {
        const auto result = minios::transition_process(state, action);
        ASSERT_TRUE(result.valid) << state << " --" << action << "-->";
        ASSERT_TRUE(result.to_state.has_value());
        EXPECT_EQ(*result.to_state, expected);
        state = *result.to_state;
    }
    EXPECT_EQ(state, "TERMINATED");
}

TEST(ProcessStateMachine, InvalidTransitionDoesNotChangeState) {
    const std::string state = "READY";
    const auto result = minios::transition_process(state, "terminate");
    EXPECT_FALSE(result.valid);
    EXPECT_EQ(result.from_state, state);
    EXPECT_FALSE(result.to_state.has_value());
}

TEST(ProcessStateMachine, RejectsUnknownStatesAndActions) {
    expect_validation_error(
        []() { minios::transition_process("new", "admit"); }, "invalid_state");
    expect_validation_error(
        []() { minios::transition_process("ZOMBIE", "admit"); }, "invalid_state");
    expect_validation_error(
        []() { minios::transition_process("NEW", "explode"); }, "invalid_action");
}

}  // namespace
