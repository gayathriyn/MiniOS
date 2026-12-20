cmake_minimum_required(VERSION 3.20)
project(MiniOSEngine VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(MINIOS_BUILD_TESTS "Build the C++ test suite" ON)

add_library(minios_core STATIC
    src/scheduler.cpp
    src/memory.cpp
    src/virtual_memory.cpp
    src/process.cpp
    src/deadlock.cpp
)

target_include_directories(minios_core
    PUBLIC
        ${CMAKE_CURRENT_SOURCE_DIR}/include
        ${CMAKE_CURRENT_SOURCE_DIR}/third_party
)

if(MSVC)
    target_compile_options(minios_core PRIVATE /W4 /permissive-)
else()
    target_compile_options(minios_core PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_executable(minios-engine src/main.cpp)
target_link_libraries(minios-engine PRIVATE minios_core)
if(MSVC)
    target_compile_options(minios-engine PRIVATE /W4 /permissive-)
else()
    target_compile_options(minios-engine PRIVATE -Wall -Wextra -Wpedantic)
endif()

# Put the executable directly in the build directory on single-config
# generators so the backend can find it without guessing a configuration name.
set_target_properties(minios-engine PROPERTIES
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}"
    RUNTIME_OUTPUT_DIRECTORY_DEBUG "${CMAKE_BINARY_DIR}"
    RUNTIME_OUTPUT_DIRECTORY_RELEASE "${CMAKE_BINARY_DIR}"
    RUNTIME_OUTPUT_DIRECTORY_RELWITHDEBINFO "${CMAKE_BINARY_DIR}"
    RUNTIME_OUTPUT_DIRECTORY_MINSIZEREL "${CMAKE_BINARY_DIR}"
)

include(CTest)
if(MINIOS_BUILD_TESTS AND BUILD_TESTING)
    include(FetchContent)
    FetchContent_Declare(
        googletest
        GIT_REPOSITORY https://github.com/google/googletest.git
        GIT_TAG v1.15.2
        GIT_SHALLOW TRUE
    )
    set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
    set(INSTALL_GTEST OFF CACHE BOOL "" FORCE)
    FetchContent_MakeAvailable(googletest)

    add_executable(minios_tests
        tests/test_scheduler.cpp
        tests/test_memory.cpp
        tests/test_virtual_memory.cpp
        tests/test_process.cpp
        tests/test_deadlock.cpp
    )
    target_link_libraries(minios_tests PRIVATE minios_core GTest::gtest_main)
    if(MSVC)
        target_compile_options(minios_tests PRIVATE /W4 /permissive-)
    else()
        target_compile_options(minios_tests PRIVATE -Wall -Wextra -Wpedantic)
    endif()
    include(GoogleTest)
    gtest_discover_tests(minios_tests)
endif()
