// Shared types of the sensor device core. No Arduino dependency, so the same
// code runs on the ESP32 and in native unit tests / the desktop simulator.
#pragma once
#include <cstddef>
#include <cstdint>

namespace aq {

// DEV-FR-04: every sensor has its own status.
enum class SensorStatus : uint8_t { Ok, Error, Missing };

const char* statusName(SensorStatus s);

// Error codes from docs/contracts.md (Contract 1). Static strings only, so a
// Reading can hold the pointer safely.
namespace err {
constexpr const char* READ_TIMEOUT = "READ_TIMEOUT";
constexpr const char* OUT_OF_RANGE = "OUT_OF_RANGE";
constexpr const char* SENSOR_DISCONNECTED = "SENSOR_DISCONNECTED";
constexpr const char* SENSOR_NOT_CONFIGURED = "SENSOR_NOT_CONFIGURED";
constexpr const char* POWER_ON_VALUE = "POWER_ON_VALUE";
constexpr const char* ADC_SATURATED = "ADC_SATURATED";
constexpr const char* UNSTABLE_SIGNAL = "UNSTABLE_SIGNAL";
constexpr const char* INJECTED_ERROR = "INJECTED_ERROR";
}  // namespace err

// One sample taken by the 1 Hz sampler.
struct Sample {
  SensorStatus status = SensorStatus::Missing;
  float value = 0.0f;               // meaningful only when status == Ok
  const char* errorCode = nullptr;  // nullptr when status == Ok
  uint64_t uptimeMs = 0;
};

// The temperature or pH part of a Contract 1 reading.
struct SensorField {
  SensorStatus status = SensorStatus::Missing;
  float value = 0.0f;  // sent as null unless status == Ok (DEV-FR-05)
  const char* errorCode = err::SENSOR_NOT_CONFIGURED;
};

constexpr size_t kCalibrationIdLen = 32;

// One reading as queued for sending (Contract 1). Fixed-size so that it can
// live in a ring buffer; the JSON is rebuilt identically on every resend.
struct Reading {
  uint32_t seq = 0;
  uint64_t uptimeMs = 0;
  int64_t measuredAtEpochS = -1;  // -1 until NTP has synchronised (DEV-FR-10)
  SensorField temperature;
  SensorField ph;
  char calibrationId[kCalibrationIdLen] = {0};
};

}  // namespace aq
