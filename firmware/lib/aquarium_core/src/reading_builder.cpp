#include "reading_builder.h"

#include <cmath>
#include <cstdio>

#include "iso_time.h"

namespace aq {

void SampleWindow::add(const Sample& s) {
  ++count_;
  if (s.status == SensorStatus::Ok) {
    ++validCount_;
    validSum_ += s.value;
  }
  newest_ = s;
}

void SampleWindow::reset() {
  count_ = 0;
  validCount_ = 0;
  validSum_ = 0.0;
  newest_ = Sample();
}

SensorField SampleWindow::toField(bool sensorConfigured) const {
  SensorField f;
  if (!sensorConfigured) {
    f.status = SensorStatus::Missing;
    f.errorCode = err::SENSOR_NOT_CONFIGURED;
    return f;
  }
  if (count_ == 0) {
    f.status = SensorStatus::Error;
    f.errorCode = err::READ_TIMEOUT;
    return f;
  }
  if (newest_.status != SensorStatus::Ok || validCount_ == 0) {
    f.status = newest_.status == SensorStatus::Missing ? SensorStatus::Missing : SensorStatus::Error;
    f.errorCode = newest_.errorCode ? newest_.errorCode : err::READ_TIMEOUT;
    return f;
  }
  f.status = SensorStatus::Ok;
  f.value = static_cast<float>(validSum_ / static_cast<double>(validCount_));
  f.errorCode = nullptr;
  return f;
}

void makeMessageId(char* out, size_t outLen, const DeviceIdentity& id, uint32_t seq) {
  std::snprintf(out, outLen, "%s-%s-%lu", id.deviceId, id.bootId, static_cast<unsigned long>(seq));
}

namespace {

void appendEscaped(std::string& s, const char* v) {
  s += '"';
  for (const char* p = v; *p; ++p) {
    const char c = *p;
    if (c == '"' || c == '\\') {
      s += '\\';
      s += c;
    } else if (static_cast<unsigned char>(c) < 0x20) {
      char buf[8];
      std::snprintf(buf, sizeof(buf), "\\u%04x", c);
      s += buf;
    } else {
      s += c;
    }
  }
  s += '"';
}

void appendField(std::string& s, const SensorField& f, const char* unit, const char* format,
                 const char* calibrationId) {
  s += "{\"value\":";
  if (f.status == SensorStatus::Ok && std::isfinite(f.value)) {
    char num[24];
    std::snprintf(num, sizeof(num), format, static_cast<double>(f.value));
    s += num;
  } else {
    s += "null";  // DEV-FR-05: never 0 for an invalid value
  }
  s += ",\"unit\":";
  appendEscaped(s, unit);
  s += ",\"status\":";
  appendEscaped(s, statusName(f.status));
  s += ",\"error_code\":";
  if (f.status == SensorStatus::Ok || f.errorCode == nullptr) {
    s += "null";
  } else {
    appendEscaped(s, f.errorCode);
  }
  if (calibrationId) {
    s += ",\"calibration_id\":";
    appendEscaped(s, calibrationId);  // DEV-FR-03: always present
  }
  s += '}';
}

}  // namespace

std::string readingToJson(const Reading& r, const DeviceIdentity& id) {
  char messageId[96];
  makeMessageId(messageId, sizeof(messageId), id, r.seq);
  std::string s;
  s.reserve(420);
  s += "{\"schema_version\":1,\"message_id\":";
  appendEscaped(s, messageId);
  s += ",\"device_id\":";
  appendEscaped(s, id.deviceId);
  s += ",\"tank_id\":";
  appendEscaped(s, id.tankId);
  char num[32];
  std::snprintf(num, sizeof(num), "%llu", static_cast<unsigned long long>(r.uptimeMs));
  s += ",\"uptime_ms\":";
  s += num;
  s += ",\"measured_at\":";
  if (r.measuredAtEpochS >= kMinValidEpochS) {
    char iso[32];
    formatIsoUtc(r.measuredAtEpochS, iso, sizeof(iso));
    appendEscaped(s, iso);
  } else {
    s += "null";  // DEV-FR-10
  }
  s += ",\"temperature\":";
  appendField(s, r.temperature, "degC", "%.2f", nullptr);
  s += ",\"ph\":";
  appendField(s, r.ph, "pH", "%.3f", r.calibrationId[0] ? r.calibrationId : "ph-cal-default");
  s += '}';
  return s;
}

std::string readingsPath(const DeviceIdentity& id) {
  std::string p = "/api/v1/devices/";
  p += id.deviceId;
  p += "/readings";
  return p;
}

}  // namespace aq
