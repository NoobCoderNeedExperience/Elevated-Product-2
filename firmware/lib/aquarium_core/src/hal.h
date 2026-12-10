// Hardware abstraction. The ESP32 build implements these with real drivers
// (firmware/src/hal_esp32.*); tests and the simulator use fakes.
#pragma once
#include <cstdint>
#include "ph_calibration.h"

namespace aq {

// Value a DS18B20 driver returns when the probe does not answer.
constexpr float kTempDisconnected = -127.0f;

class ITemperatureSensor {
 public:
  virtual ~ITemperatureSensor() = default;
  virtual bool begin() = 0;               // false if no probe was found
  virtual void requestConversion() = 0;  // start a conversion, never blocks
  // Result of the last conversion in degC, kTempDisconnected when the probe
  // does not answer, NAN when no result is available yet.
  virtual float readCelsius() = 0;
};

class IPhSensor {
 public:
  virtual ~IPhSensor() = default;
  // Median voltage at the ADC pin over a short burst, in mV, and the spread
  // (max - min) of that burst. Returns false if the ADC could not be read.
  virtual bool readMillivolts(float& medianMv, float& spreadMv) = 0;
};

class IClock {
 public:
  virtual ~IClock() = default;
  virtual uint64_t uptimeMs() = 0;
  virtual bool timeSynced() = 0;      // true once NTP has set the clock
  virtual int64_t epochSeconds() = 0;  // valid only when timeSynced()
};

class ICalibrationStore {
 public:
  virtual ~ICalibrationStore() = default;
  virtual bool load(PhCalibration& out) = 0;
  virtual bool save(const PhCalibration& cal) = 0;
  virtual uint32_t nextCalibrationNumber() = 0;  // persistent counter
};

// Mutual exclusion for data shared between the sensor task and the network
// task. The native build uses a no-op lock.
class ILock {
 public:
  virtual ~ILock() = default;
  virtual void lock() = 0;
  virtual void unlock() = 0;
};

class NoLock : public ILock {
 public:
  void lock() override {}
  void unlock() override {}
};

class LockGuard {
 public:
  explicit LockGuard(ILock& l) : l_(l) { l_.lock(); }
  ~LockGuard() { l_.unlock(); }
  LockGuard(const LockGuard&) = delete;
  LockGuard& operator=(const LockGuard&) = delete;

 private:
  ILock& l_;
};

struct HttpResult {
  int status = -1;  // HTTP status, or < 0 for a transport error / timeout
};

class ITransport {
 public:
  virtual ~ITransport() = default;
  virtual bool connected() = 0;
  // POST a JSON body to API_BASE_URL + path with the device bearer token.
  virtual HttpResult postJson(const char* path, const char* body) = 0;
};

}  // namespace aq
