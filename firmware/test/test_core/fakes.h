#pragma once
#include <cmath>
#include <string>
#include <vector>

#include "hal.h"

namespace fakes {

struct Clock : aq::IClock {
  uint64_t now = 0;
  bool synced = false;
  int64_t epochAtZero = 1797033600;  // 2026-12-12T00:00:00Z
  uint64_t uptimeMs() override { return now; }
  bool timeSynced() override { return synced; }
  int64_t epochSeconds() override { return epochAtZero + static_cast<int64_t>(now / 1000); }
};

struct Temp : aq::ITemperatureSensor {
  float value = 26.2f;
  int requests = 0;
  bool begin() override { return value > -100.0f; }
  void requestConversion() override { ++requests; }
  float readCelsius() override { return value; }
};

struct Ph : aq::IPhSensor {
  float mv = 1480.0f;
  float spread = 5.0f;
  bool ok = true;
  bool readMillivolts(float& m, float& s) override {
    m = mv;
    s = spread;
    return ok;
  }
};

struct CalStore : aq::ICalibrationStore {
  bool has = false;
  aq::PhCalibration stored;
  uint32_t counter = 0;
  bool load(aq::PhCalibration& out) override {
    if (!has) return false;
    out = stored;
    return true;
  }
  bool save(const aq::PhCalibration& c) override {
    stored = c;
    has = true;
    return true;
  }
  uint32_t nextCalibrationNumber() override { return ++counter; }
};

struct Transport : aq::ITransport {
  bool up = true;
  std::vector<int> answers;  // consumed front to back; default 201
  std::vector<std::string> bodies;
  std::string lastPath;
  bool connected() override { return up; }
  aq::HttpResult postJson(const char* path, const char* body) override {
    lastPath = path;
    bodies.emplace_back(body);
    aq::HttpResult r;
    if (answers.empty()) {
      r.status = 201;
    } else {
      r.status = answers.front();
      answers.erase(answers.begin());
    }
    return r;
  }
};

}  // namespace fakes
