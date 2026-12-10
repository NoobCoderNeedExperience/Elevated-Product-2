#include "device_app.h"

#include <cmath>
#include <cstring>

#include "sample_validation.h"

namespace aq {

DeviceApp::DeviceApp(const DeviceConfig& cfg, ITemperatureSensor& temp, IPhSensor& ph, IClock& clock,
                     ICalibrationStore& calStore, ReadingQueue& queue)
    : cfg_(cfg), tempSensor_(temp), phSensor_(ph), clock_(clock), calStore_(calStore), queue_(queue) {}

void DeviceApp::begin() {
  if (!calStore_.load(cal_)) cal_ = defaultPhCalibration();
  if (cfg_.temperatureEnabled) tempSensor_.begin();
  const uint64_t now = clock_.uptimeMs();
  nextSampleAt_ = now;
  nextReadingAt_ = now + cfg_.readingIntervalMs;
}

void DeviceApp::tick() {
  const uint64_t now = clock_.uptimeMs();
  if (now >= nextSampleAt_) {
    sampleOnce(now);
    nextSampleAt_ += cfg_.sampleIntervalMs;
    if (nextSampleAt_ <= now) nextSampleAt_ = now + cfg_.sampleIntervalMs;  // fell behind: skip
  }
  if (now >= nextReadingAt_) {
    buildReading(now);
    nextReadingAt_ += cfg_.readingIntervalMs;
    if (nextReadingAt_ <= now) nextReadingAt_ = now + cfg_.readingIntervalMs;
  }
}

Sample DeviceApp::sampleTemperature(uint64_t now, bool& produced) {
  produced = true;
  switch (injTemp_.mode) {
    case InjectMode::Stale: produced = false; return Sample();
    case InjectMode::Error: {
      Sample s;
      s.status = SensorStatus::Error;
      s.errorCode = err::INJECTED_ERROR;
      s.uptimeMs = now;
      return s;
    }
    case InjectMode::Value: return checkTemperatureValue(injTemp_.value, now);
    default: break;
  }
  if (!conversionRequested_) {
    // First call: start a conversion, the result is read one second later.
    tempSensor_.requestConversion();
    conversionRequested_ = true;
    produced = false;
    return Sample();
  }
  const float raw = tempSensor_.readCelsius();
  tempSensor_.requestConversion();  // next result ready by the next sample
  return validateTemperature(raw, now);
}

Sample DeviceApp::samplePh(uint64_t now, bool& produced) {
  produced = true;
  switch (injPh_.mode) {
    case InjectMode::Stale: produced = false; return Sample();
    case InjectMode::Error: {
      Sample s;
      s.status = SensorStatus::Error;
      s.errorCode = err::INJECTED_ERROR;
      s.uptimeMs = now;
      return s;
    }
    case InjectMode::Value: return checkPhValue(injPh_.value, now);
    default: break;
  }
  float mv = NAN, spread = 0;
  const bool ok = phSensor_.readMillivolts(mv, spread);
  lastPhMv_ = mv;
  const bool tempFresh = haveValidTemp_ && now - lastValidTempAt_ <= cfg_.staleAfterMs;
  Sample s = validatePh(ok, mv, spread, cal_, tempFresh ? lastValidTemp_ : NAN, now);
  if (ok && mv >= kPhPinMinMv && mv <= kPhPinMaxMv && spread <= kPhMaxSpreadMv) {
    mvHistory_[mvNext_] = mv;
    mvNext_ = (mvNext_ + 1) % kMvHistory;
    if (mvCount_ < kMvHistory) ++mvCount_;
  }
  return s;
}

void DeviceApp::sampleOnce(uint64_t now) {
  if (cfg_.temperatureEnabled) {
    bool produced = false;
    Sample s = sampleTemperature(now, produced);
    if (produced) {
      tempWindow_.add(s);
      lastTemp_ = s;
      haveTemp_ = true;
      ++tempSamples_;
      if (s.status == SensorStatus::Ok) {
        haveValidTemp_ = true;
        lastValidTemp_ = s.value;
        lastValidTempAt_ = now;
      }
      newSample_ = true;
    }
  }
  if (cfg_.phEnabled) {
    bool produced = false;
    Sample s = samplePh(now, produced);
    if (produced) {
      phWindow_.add(s);
      lastPh_ = s;
      havePh_ = true;
      if (s.status == SensorStatus::Ok) {
        haveValidPh_ = true;
        lastValidPh_ = s.value;
        lastValidPhAt_ = now;
      }
      newSample_ = true;
    }
  }
}

void DeviceApp::buildReading(uint64_t now) {
  Reading r;
  r.seq = ++seq_;
  r.uptimeMs = now;
  r.measuredAtEpochS = clock_.timeSynced() ? clock_.epochSeconds() : -1;
  r.temperature = tempWindow_.toField(cfg_.temperatureEnabled);
  r.ph = phWindow_.toField(cfg_.phEnabled);
  std::strncpy(r.calibrationId, cal_.id, sizeof(r.calibrationId) - 1);
  r.calibrationId[sizeof(r.calibrationId) - 1] = '\0';
  queue_.push(r);
  tempWindow_.reset();
  phWindow_.reset();
}

ValueState DeviceApp::stateFor(bool enabled, const Sample& last, bool haveLast, bool haveValid,
                               uint64_t lastValidAt, uint64_t now) const {
  if (!enabled) return ValueState::Invalid;
  if (haveLast && now - last.uptimeMs <= cfg_.invalidRecentMs && last.status != SensorStatus::Ok) {
    return ValueState::Invalid;
  }
  if (haveValid && now - lastValidAt <= cfg_.staleAfterMs) return ValueState::Value;
  if (haveValid) return ValueState::Stale;
  if (now >= cfg_.staleAfterMs) return ValueState::Stale;
  return ValueState::Waiting;
}

DisplayState DeviceApp::display(bool wifiConnected) {
  const uint64_t now = clock_.uptimeMs();
  DisplayState d;
  d.tempState = stateFor(cfg_.temperatureEnabled, lastTemp_, haveTemp_, haveValidTemp_, lastValidTempAt_, now);
  d.tempC = lastValidTemp_;
  d.phState = stateFor(cfg_.phEnabled, lastPh_, havePh_, haveValidPh_, lastValidPhAt_, now);
  d.phValue = lastValidPh_;
  d.wifiConnected = wifiConnected;
  d.timeSynced = clock_.timeSynced();
  d.queued = queue_.size();
  return d;
}

bool DeviceApp::takeNewSampleFlag() {
  const bool f = newSample_;
  newSample_ = false;
  return f;
}

float DeviceApp::recentPhMillivolts(bool& ok) const {
  ok = mvCount_ >= 5;
  if (mvCount_ == 0) return NAN;
  double sum = 0;
  for (size_t i = 0; i < mvCount_; ++i) sum += mvHistory_[i];
  return static_cast<float>(sum / static_cast<double>(mvCount_));
}

CalResult DeviceApp::calibrationAddPoint(float bufferPh) {
  bool ok = false;
  const float mv = recentPhMillivolts(ok);
  if (!ok) return CalResult::VoltageSpanTooSmall;
  return calibrator_.addPoint(bufferPh, mv);
}

CalResult DeviceApp::calibrationSave() {
  PhCalibration next = cal_;
  const uint64_t now = clock_.uptimeMs();
  const bool tempFresh = haveValidTemp_ && now - lastValidTempAt_ <= cfg_.staleAfterMs;
  CalResult r = calibrator_.fit(next, tempFresh ? lastValidTemp_ : NAN);
  if (r != CalResult::Ok) return r;
  makeCalibrationId(next.id, sizeof(next.id), clock_.timeSynced() ? clock_.epochSeconds() : -1, now,
                    calStore_.nextCalibrationNumber());
  calStore_.save(next);
  cal_ = next;
  calibrator_.clear();
  return CalResult::Ok;
}

void DeviceApp::calibrationRestoreDefault() {
  cal_ = defaultPhCalibration();
  calStore_.save(cal_);
}

}  // namespace aq
