#include "sample_validation.h"

#include <cmath>

namespace aq {

namespace {
Sample errorSample(const char* code, uint64_t t) {
  Sample s;
  s.status = SensorStatus::Error;
  s.errorCode = code;
  s.uptimeMs = t;
  return s;
}
Sample okSample(float v, uint64_t t) {
  Sample s;
  s.status = SensorStatus::Ok;
  s.value = v;
  s.errorCode = nullptr;
  s.uptimeMs = t;
  return s;
}
}  // namespace

Sample checkTemperatureValue(float c, uint64_t t) {
  if (std::isnan(c) || std::isinf(c)) return errorSample(err::READ_TIMEOUT, t);
  if (c < kTempMinC || c > kTempMaxC) return errorSample(err::OUT_OF_RANGE, t);
  return okSample(c, t);
}

Sample checkPhValue(float ph, uint64_t t) {
  if (std::isnan(ph) || std::isinf(ph)) return errorSample(err::READ_TIMEOUT, t);
  if (ph < kPhMin || ph > kPhMax) return errorSample(err::OUT_OF_RANGE, t);
  return okSample(ph, t);
}

Sample validateTemperature(float rawC, uint64_t t) {
  if (std::isnan(rawC)) return errorSample(err::READ_TIMEOUT, t);
  if (rawC <= kTempDisconnectedThreshold) return errorSample(err::SENSOR_DISCONNECTED, t);
  // 85.0 degC is the DS18B20 power-on register value: a conversion never ran.
  if (std::fabs(rawC - 85.0f) < 0.001f) return errorSample(err::POWER_ON_VALUE, t);
  return checkTemperatureValue(rawC, t);
}

Sample validatePh(bool pinOk, float medianMv, float spreadMv, const PhCalibration& cal, float waterTempC,
                  uint64_t t) {
  if (!pinOk || std::isnan(medianMv)) return errorSample(err::READ_TIMEOUT, t);
  if (medianMv < kPhPinMinMv) return errorSample(err::SENSOR_DISCONNECTED, t);
  if (medianMv > kPhPinMaxMv) return errorSample(err::ADC_SATURATED, t);
  if (spreadMv > kPhMaxSpreadMv) return errorSample(err::UNSTABLE_SIGNAL, t);
  return checkPhValue(phFromMillivolts(cal, medianMv, waterTempC), t);
}

}  // namespace aq
