// pH calibration math (DEV-FR-02, DEV-FR-03, UC-7).
//
// The calibration maps the voltage at the ESP32 ADC pin (after the voltage
// divider) to pH with a straight line: pH = slope * mV + offset. It is fitted
// from 2 or 3 standard buffers (pH 4.01, 6.86, 9.18) by least squares, so the
// divider ratio and the conditioning board gain are absorbed automatically.
#pragma once
#include <cstddef>
#include <cstdint>
#include "aq_types.h"

namespace aq {

struct PhCalibration {
  char id[kCalibrationIdLen] = "ph-cal-default";
  float slope = 0.0f;   // pH per mV at the ADC pin (negative for most boards)
  float offset = 0.0f;  // pH at 0 mV
  float tempC = 25.0f;  // water temperature during calibration
  uint8_t points = 0;   // 0 = built-in default, not a real calibration
};

// Typical PH-4502C board: 2.50 V at pH 7, -0.18 V per pH at the board output,
// read through a 4.7k/6.8k divider (ratio 0.5913). Only a starting point:
// readings with this calibration are flagged uncalibrated by the backend.
PhCalibration defaultPhCalibration();

// pH from pin voltage. If waterTempC is a valid temperature the Nernst slope
// is corrected from the calibration temperature (automatic temperature
// compensation); pass NAN to skip compensation.
float phFromMillivolts(const PhCalibration& cal, float mv, float waterTempC);

// Pin voltage the calibration expects for a given pH (used by the simulator).
float millivoltsForPh(const PhCalibration& cal, float ph);

// Slope in mV per pH unit at the pin (for display / sanity checks).
float slopeMvPerPh(const PhCalibration& cal);

bool isStandardBuffer(float bufferPh);

enum class CalResult : uint8_t {
  Ok,
  NotEnoughPoints,
  NotStandardBuffer,
  BuffersTooClose,
  VoltageSpanTooSmall,
};
const char* calResultMessage(CalResult r);

class PhCalibrator {
 public:
  static constexpr size_t kMaxPoints = 3;

  void clear() { count_ = 0; }
  size_t count() const { return count_; }
  // Records (or replaces) the voltage measured in a standard buffer.
  CalResult addPoint(float bufferPh, float mv);
  // Least-squares line through the recorded points. Does not set the id.
  CalResult fit(PhCalibration& out, float tempC) const;
  float bufferAt(size_t i) const { return buffers_[i]; }
  float mvAt(size_t i) const { return mvs_[i]; }

 private:
  float buffers_[kMaxPoints] = {0};
  float mvs_[kMaxPoints] = {0};
  size_t count_ = 0;
};

// "ph-cal-20261218-3" when the clock is synced, "ph-cal-u<uptime_s>-3" if not.
void makeCalibrationId(char* out, size_t outLen, int64_t epochS, uint64_t uptimeMs, uint32_t number);

}  // namespace aq
