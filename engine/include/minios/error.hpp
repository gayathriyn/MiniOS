#pragma once

#include <stdexcept>
#include <string>
#include <utility>

namespace minios {

/// Error raised when a request is syntactically valid JSON but violates a
/// domain rule (for example a zero burst time or an unknown algorithm).
class ValidationError : public std::runtime_error {
public:
    ValidationError(std::string code, const std::string& message)
        : std::runtime_error(message), code_(std::move(code)) {}

    [[nodiscard]] const std::string& code() const noexcept { return code_; }

private:
    std::string code_;
};

}  // namespace minios
