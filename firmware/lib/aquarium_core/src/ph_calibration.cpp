#include "ph_calibration.h"

#include <cmath>
#include <cstdio>
#include <cstring>

#include "iso_time.h"

namespace aq {

namespace {
constexpr float kKelvin = 273.15f;
constexpr float kStandardBuffers[] = {4.01f, 6.86f, 9.18f};
}  // namespace

PhCalibration defaultPhCalibration() {
  PhCalibration c;
  std::snprintf(c.id, sizeof(c.id), "%s", "ph-cal-default");
  const float divider = 6.8f / (4.7f + 6.8f);
  const float mvAt7 = 2500.0f * divider;
  const float mvPerPh = -180.0f * divider;  // board output falls as pH rises
  c.slope = 1.0f / mvPerPh;
  c.offset = 7.0f - c.slope * mvAt7;
  c.tempC = 25.0f;
  c.points = 0;
  return c;
}

float phFromMillivolts(const PhCalibration& cal, float mv, float waterTempC) {
  if (std::isnan(waterTempC) || waterTempC < -10.0f || waterTempC > 80.0f) {
    return cal.slope * mv + cal.offset;
  }
  // Rotate the line around pH 7 by the ratio of absolute temperatures.
  const float mv7 = (7.0f - cal.offset) / cal.slope;
  const float k = (cal.tempC + kKelvin) / (waterTempC + kKelvin);
  return 7.0f + cal.slope * k * (mv - mv7);
}

float millivoltsForPh(const PhCalibration& cal, float ph) { return (ph - cal.offset) / cal.slope; }

float slopeMvPerPh(const PhCalibration& cal) { return cal.slope == 0.0f ? 0.0f : 1.0f / cal.slope; }

bool isStandardBuffer(float bufferPh) {
  for (float b : kStandardBuffers) {
    if (std::fabs(b - bufferPh) < 0.005f) return true;
  }
  return false;
}

const char* calResultMessage(CalResult r) {
  switch (r) {
    case CalResult::Ok: return "ok";
    case CalResult::NotEnoughPoints: return "need at least 2 buffers";
    case CalResult::NotStandardBuffer: return "buffer must be 4.01, 6.86 or 9.18";
    case CalResult::BuffersTooClose: return "buffers must differ by at least 1 pH";
    case CalResult::VoltageSpanTooSmall: return "voltage barely changed between buffers: check probe";
  }
  return "?";
}

CalResult PhCalibrator::addPoint(float bufferPh, float mv) {
  if (!isStandardBuffer(bufferPh)) return CalResult::NotStandardBuffer;
  for (size_t i = 0; i < count_; ++i) {
    if (std::fabs(buffers_[i] - bufferPh) < 0.005f) {
      mvs_[i] = mv;
      return CalResult::Ok;
    }
  }
  if (count_ >= kMaxPoints) return CalResult::NotStandardBuffer;  // unreachable: 3 buffers
  buffers_[count_] = bufferPh;
  mvs_[count_] = mv;
  ++count_;
  return CalResult::Ok;
}

CalResult PhCalibrator::fit(PhCalibration& out, float tempC) const {
  if (count_ < 2) return CalResult::NotEnoughPoints;
  float minB = buffers_[0], maxB = buffers_[0], minV = mvs_[0], maxV = mvs_[0];
  double sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (size_t i = 0; i < count_; ++i) {
    minB = std::fmin(minB, buffers_[i]);
    maxB = std::fmax(maxB, buffers_[i]);
    minV = std::fmin(minV, mvs_[i]);
    maxV = std::fmax(maxV, mvs_[i]);
    sx += mvs_[i];
    sy += buffers_[i];
    sxx += static_cast<double>(mvs_[i]) * mvs_[i];
    sxy += static_cast<double>(mvs_[i]) * buffers_[i];
  }
  if (maxB - minB < 1.0f) return CalResult::BuffersTooClose;
  // A healthy probe changes tens of mV per pH even after the divider.
  if ((maxV - minV) / (maxB - minB) < 10.0f) return CalResult::VoltageSpanTooSmall;
  const double n = static_cast<double>(count_);
  const double denom = n * sxx - sx * sx;
  const double slope = (n * sxy - sx * sy) / denom;
  out.slope = static_cast<float>(slope);
  out.offset = static_cast<float>((sy - slope * sx) / n);
  out.tempC = std::isnan(tempC) ? 25.0f : tempC;
  out.points = static_cast<uint8_t>(count_);
  return CalResult::Ok;
}

void makeCalibrationId(char* out, size_t outLen, int64_t epochS, uint64_t uptimeMs, uint32_t number) {
  if (epochS > 0) {
    CivilDate d = civilFromEpoch(epochS);
    std::snprintf(out, outLen, "ph-cal-%04d%02d%02d-%lu", d.year, d.month, d.day,
                  static_cast<unsigned long>(number));
  } else {
    std::snprintf(out, outLen, "ph-cal-u%lu-%lu", static_cast<unsigned long>(uptimeMs / 1000),
                  static_cast<unsigned long>(number));
  }
}

}  // namespace aq
