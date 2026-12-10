// Contract 1 reading: aggregation of 1 Hz samples into one reading every 15 s
// and the exact JSON body sent to POST /api/v1/devices/{device_id}/readings.
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

#include "aq_types.h"

namespace aq {

struct DeviceIdentity {
  const char* deviceId;
  const char* tankId;
  const char* bootId;  // random per boot, keeps message_id unique after a reset (DEV-NFR-06)
};

// Collects the samples of one 15 s window for one sensor.
class SampleWindow {
 public:
  void add(const Sample& s);
  void reset();
  // Reading field: the mean of the valid samples if the newest sample is
  // valid, otherwise an error with the newest error code. An empty window is
  // reported as READ_TIMEOUT. Never 0 for missing data (DEV-FR-05).
  SensorField toField(bool sensorConfigured) const;
  size_t count() const { return count_; }
  size_t validCount() const { return validCount_; }

 private:
  size_t count_ = 0;
  size_t validCount_ = 0;
  double validSum_ = 0.0;
  Sample newest_;
};

// "dev-01-a1b2c3-42"; matches the backend's [A-Za-z0-9_-]{1,100} rule.
void makeMessageId(char* out, size_t outLen, const DeviceIdentity& id, uint32_t seq);

// Deterministic: the same Reading always gives byte-identical JSON, so a
// resend after an outage is answered 200 and never 409 (DEV-FR-12).
std::string readingToJson(const Reading& r, const DeviceIdentity& id);

// Path for the reading endpoint: "/api/v1/devices/dev-01/readings".
std::string readingsPath(const DeviceIdentity& id);

}  // namespace aq
