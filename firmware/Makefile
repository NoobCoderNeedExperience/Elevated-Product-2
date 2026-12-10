# Native build of the device core, for machines without PlatformIO.
#   make test   - unit tests (same sources as `pio test -e native`)
#   make sim    - desktop simulator (prints readings and LCD frames)
CXX ?= g++
CXXFLAGS ?= -std=c++17 -O1 -g -Wall -Wextra -Werror -Wno-missing-field-initializers
CORE := lib/aquarium_core/src
SRCS := $(wildcard $(CORE)/*.cpp)
BUILD := .build

.PHONY: test sim clean
test: $(BUILD)/core_tests
	./$(BUILD)/core_tests

$(BUILD)/core_tests: $(SRCS) test/test_core/test_main.cpp $(wildcard $(CORE)/*.h) test/test_core/fakes.h
	@mkdir -p $(BUILD)
	$(CXX) $(CXXFLAGS) -I$(CORE) -Itest/unity_shim -Itest/test_core $(SRCS) test/test_core/test_main.cpp -o $@

sim: $(BUILD)/device_sim

$(BUILD)/device_sim: $(SRCS) sim/device_sim.cpp $(wildcard $(CORE)/*.h)
	@mkdir -p $(BUILD)
	$(CXX) $(CXXFLAGS) -I$(CORE) $(SRCS) sim/device_sim.cpp -o $@

clean:
	rm -rf $(BUILD)
