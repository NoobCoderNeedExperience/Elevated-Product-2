// The device's sampling loop (DEV-FR-01..07, 14..15): 1 Hz samples, one
// Contract 1 reading every 15 s into the offline queue, LCD state, pH
// calibration and fault injection for tests. Runs in the sensor task.
#pragma once
#include <cstddef>
#include <cstdint>

#include "aq_types.h"
#include "hal.h"
#include "lcd_format.h"
#include "ph_calibration.h"
#include "reading_builder.h"
#include "reading_queue.h"

namespace aq {

struct DeviceConfig {
  DeviceIdentity id{"dev-01", "tank-01", "000000"};
  bool temperatureEnabled = true;
  bool phEnabled = true;
  uint32_t sampleIntervalMs = 1000;    // DEV-FR-01
  uint32_t readingIntervalMs = 15000;  // DEV-FR-08
  uint32_t staleAfterMs = 30000;       // glossary "Stale"
  uint32_t invalidRecentMs = 3000;     // an error sample younger than this shows INVALID
};

enum class InjectMode : uint8_t { Off, Value, Error, Stale };
struct Injection {
  InjectMode mode = InjectMode::Off;
  float value = 0.0f;
};

class DeviceApp {
 public:
  DeviceApp(const DeviceConfig& cfg, ITemperatureSensor& temp, IPhSensor& ph, IClock& clock,
            ICalibrationStore& calStore, ReadingQueue& queue);

  void begin();
  // Call at least every 100 ms; never blocks.
  void tick();

  DisplayState display(bool wifiConnected);

  // Fault injection for DEV-FR-07 / DEV-FR-15 tests (serial "inject" command).
  void injectTemperature(const Injection& inj) { injTemp_ = inj; }
  void injectPh(const Injection& inj) { injPh_ = inj; }

  // pH calibration (serial "cal" commands, UC-7).
  float recentPhMillivolts(bool& ok) const;  // mean of the last valid pin voltages
  CalResult calibrationAddPoint(float bufferPh);
  CalResult calibrationSave();
  void calibrationClearPoints() { calibrator_.clear(); }
  void calibrationRestoreDefault();
  const PhCalibration& calibration() const { return cal_; }
  const PhCalibrator& calibrator() const { return calibrator_; }

  const Sample& lastTemperatureSample() const { return lastTemp_; }
  const Sample& lastPhSample() const { return lastPh_; }
  float lastPhMillivolts() const { return lastPhMv_; }
  uint32_t temperatureSampleCount() const { return tempSamples_; }
  uint32_t readingsCreated() const { return seq_; }
  // True once per new sample, so the caller can log it.
  bool takeNewSampleFlag();

  const DeviceConfig& config() const { return cfg_; }

 private:
  void sampleOnce(uint64_t now);
  void buildReading(uint64_t now);
  Sample sampleTemperature(uint64_t now, bool& produced);
  Sample samplePh(uint64_t now, bool& produced);
  ValueState stateFor(bool enabled, const Sample& last, bool haveLast, bool haveValid, uint64_t lastValidAt,
                      uint64_t now) const;

  DeviceConfig cfg_;
  ITemperatureSensor& tempSensor_;
  IPhSensor& phSensor_;
  IClock& clock_;
  ICalibrationStore& calStore_;
  ReadingQueue& queue_;

  PhCalibration cal_;
  PhCalibrator calibrator_;
  Injection injTemp_, injPh_;

  SampleWindow tempWindow_, phWindow_;
  Sample lastTemp_, lastPh_;
  bool haveTemp_ = false, havePh_ = false;
  bool haveValidTemp_ = false, haveValidPh_ = false;
  float lastValidTemp_ = 0, lastValidPh_ = 0;
  uint64_t lastValidTempAt_ = 0, lastValidPhAt_ = 0;
  float lastPhMv_ = 0;

  static constexpr size_t kMvHistory = 10;
  float mvHistory_[kMvHistory] = {0};
  size_t mvCount_ = 0, mvNext_ = 0;

  bool conversionRequested_ = false;
  uint64_t nextSampleAt_ = 0, nextReadingAt_ = 0;
  uint32_t seq_ = 0;
  uint32_t tempSamples_ = 0;
  bool newSample_ = false;
};

}  // namespace aq
