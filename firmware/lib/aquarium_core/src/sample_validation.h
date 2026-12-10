// Turns raw driver output into validated samples (DEV-FR-04..07).
#pragma once
#include "aq_types.h"
#include "ph_calibration.h"

namespace aq {

// Physically plausible ranges from the spec (DEV-FR-07).
constexpr float kTempMinC = 0.0f;
constexpr float kTempMaxC = 50.0f;
constexpr float kPhMin = 0.0f;
constexpr float kPhMax = 14.0f;

// ADC sanity limits at the pin (DEV-NFR-07 keeps the pin below 3.3 V; the
// ESP32 ADC reads at most ~3100 mV with 11 dB attenuation).
constexpr float kPhPinMinMv = 50.0f;      // below: board unplugged (divider pulls pin to 0 V)
constexpr float kPhPinMaxMv = 3050.0f;    // above: saturated
constexpr float kPhMaxSpreadMv = 150.0f;  // noisy burst: loose probe cable
// DallasTemperature returns -127 when the probe does not answer.
constexpr float kTempDisconnectedThreshold = -100.0f;

Sample validateTemperature(float rawC, uint64_t uptimeMs);

// pinOk = false when the ADC read itself failed.
Sample validatePh(bool pinOk, float medianMv, float spreadMv, const PhCalibration& cal, float waterTempC,
                  uint64_t uptimeMs);

// Range check shared by injected values (used by the fault-injection CLI).
Sample checkTemperatureValue(float c, uint64_t uptimeMs);
Sample checkPhValue(float ph, uint64_t uptimeMs);

}  // namespace aq
