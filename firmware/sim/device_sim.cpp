// Desktop simulator of the sensor device: the real device core with
// simulated sensors, clock and network. Prints every request body the device
// would send ("READING {json}") and every LCD change ("LCD line1|line2").
//
//   make sim && ./.build/device_sim --scenario heater_fail --minutes 10
//
// Scenarios: normal, heater_fail (UC-3), ph_unplug (UC-4), temp_unplug,
// wifi_outage (UC-5: Wi-Fi off from minute 1 to minute 4), unsynced (NTP late).
// tools/contract-test posts these bodies to the backend to prove that the
// firmware and the backend agree on Contract 1.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>

#include "device_app.h"
#include "lcd_format.h"
#include "ph_calibration.h"
#include "reading_queue.h"
#include "uplink.h"

using namespace aq;

namespace {

struct SimClock : IClock {
  uint64_t now = 0;
  uint64_t syncAtMs = 3000;
  int64_t epochAtZero = 1797033600;  // 2026-12-12T00:00:00Z
  uint64_t uptimeMs() override { return now; }
  bool timeSynced() override { return now >= syncAtMs; }
  int64_t epochSeconds() override { return epochAtZero + static_cast<int64_t>(now / 1000); }
};

struct World {
  std::string scenario = "normal";
  double waterC(uint64_t ms) const {
    double base = 26.2 + 0.05 * std::sin(static_cast<double>(ms) / 60000.0);
    if (scenario == "heater_fail" && ms > 60000) {
      // Water warms 1 degC per minute up to 31 degC, after minute 7 it cools again.
      double t = static_cast<double>(ms - 60000) / 60000.0;
      if (t < 5.0) return std::fmin(base + t, 31.0);
      return std::fmax(base + 5.0 - (t - 5.0) * 1.5, 26.0);
    }
    return base;
  }
  double ph(uint64_t ms) const { return 7.10 + 0.02 * std::sin(static_cast<double>(ms) / 45000.0); }
  bool phUnplugged(uint64_t ms) const { return scenario == "ph_unplug" && ms > 60000 && ms < 300000; }
  bool tempUnplugged(uint64_t ms) const { return scenario == "temp_unplug" && ms > 60000 && ms < 300000; }
  bool wifiUp(uint64_t ms) const { return !(scenario == "wifi_outage" && ms > 60000 && ms < 240000); }
};

struct SimTemp : ITemperatureSensor {
  World* w;
  SimClock* c;
  float pending = NAN;
  bool begin() override { return true; }
  void requestConversion() override {
    pending = w->tempUnplugged(c->now) ? kTempDisconnected : static_cast<float>(w->waterC(c->now));
  }
  float readCelsius() override { return pending; }
};

struct SimPh : IPhSensor {
  World* w;
  SimClock* c;
  PhCalibration truth = defaultPhCalibration();
  bool readMillivolts(float& mv, float& spread) override {
    if (w->phUnplugged(c->now)) {
      mv = 3.0f;  // divider pulls the pin to 0 V
      spread = 2.0f;
      return true;
    }
    mv = millivoltsForPh(truth, static_cast<float>(w->ph(c->now)));
    spread = 6.0f;
    return true;
  }
};

struct MemStore : ICalibrationStore {
  bool load(PhCalibration&) override { return false; }
  bool save(const PhCalibration&) override { return true; }
  uint32_t nextCalibrationNumber() override { return 1; }
};

struct SimNet : ITransport {
  World* w;
  SimClock* c;
  bool connected() override { return w->wifiUp(c->now); }
  HttpResult postJson(const char*, const char* body) override {
    std::printf("READING %s\n", body);
    HttpResult r;
    r.status = 201;
    return r;
  }
};

}  // namespace

int main(int argc, char** argv) {
  World world;
  double minutes = 10;
  const char* device = "dev-01";
  const char* tank = "tank-01";
  for (int i = 1; i + 1 < argc; i += 2) {
    if (!std::strcmp(argv[i], "--scenario")) world.scenario = argv[i + 1];
    else if (!std::strcmp(argv[i], "--minutes")) minutes = std::atof(argv[i + 1]);
    else if (!std::strcmp(argv[i], "--device")) device = argv[i + 1];
    else if (!std::strcmp(argv[i], "--tank")) tank = argv[i + 1];
  }

  SimClock clock;
  if (world.scenario == "unsynced") clock.syncAtMs = 40000;
  SimTemp temp;
  temp.w = &world;
  temp.c = &clock;
  SimPh ph;
  ph.w = &world;
  ph.c = &clock;
  MemStore store;
  SimNet net;
  net.w = &world;
  net.c = &clock;
  static NoLock lock;
  static ReadingQueue queue(lock);

  DeviceConfig cfg;
  cfg.id = DeviceIdentity{device, tank, "51a0c3"};
  DeviceApp app(cfg, temp, ph, clock, store, queue);
  app.begin();
  Uplink uplink(queue, net, clock, cfg.id);

  std::string lastLcd;
  const uint64_t end = static_cast<uint64_t>(minutes * 60000.0);
  while (clock.now < end) {
    clock.now += 50;
    app.tick();
    uplink.tick();
    LcdLines l = formatLcd(app.display(net.connected()));
    std::string frame = std::string(l.line1) + "|" + l.line2;
    if (frame != lastLcd) {
      std::printf("LCD t=%llus %s\n", static_cast<unsigned long long>(clock.now / 1000), frame.c_str());
      lastLcd = frame;
    }
  }
  std::fprintf(stderr, "scenario=%s readings=%lu delivered=%lu queued=%u\n", world.scenario.c_str(),
               static_cast<unsigned long>(app.readingsCreated()),
               static_cast<unsigned long>(uplink.stats().delivered), static_cast<unsigned>(queue.size()));
  return 0;
}
