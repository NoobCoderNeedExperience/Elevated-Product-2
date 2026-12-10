// ESP32 implementations of the hardware abstraction (aquarium_core/hal.h).
#pragma once
#include <Arduino.h>
#include <DallasTemperature.h>
#include <HTTPClient.h>
#include <LiquidCrystal_I2C.h>
#include <OneWire.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

#include "hal.h"
#include "lcd_format.h"

// DS18B20 on 1-Wire (C1). Conversions are started and collected without
// waiting, so sampling never blocks the LCD or the network (DEV-FR-01).
class Ds18b20Sensor : public aq::ITemperatureSensor {
 public:
  explicit Ds18b20Sensor(uint8_t pin);
  bool begin() override;
  void requestConversion() override;
  float readCelsius() override;

 private:
  OneWire oneWire_;
  DallasTemperature bus_;
  DeviceAddress address_{};
  bool found_ = false;
  bool requested_ = false;
  uint32_t lastSearchMs_ = 0;
};

// Analogue pH board output through the divider (C5).
class PhAdcSensor : public aq::IPhSensor {
 public:
  explicit PhAdcSensor(uint8_t pin) : pin_(pin) {}
  void begin();
  bool readMillivolts(float& medianMv, float& spreadMv) override;

 private:
  uint8_t pin_;
};

class Esp32Clock : public aq::IClock {
 public:
  void begin(const char* s1, const char* s2, const char* s3);
  uint64_t uptimeMs() override;
  bool timeSynced() override;
  int64_t epochSeconds() override;
};

// Calibration kept in NVS flash, survives power cycles.
class NvsCalibrationStore : public aq::ICalibrationStore {
 public:
  bool load(aq::PhCalibration& out) override;
  bool save(const aq::PhCalibration& cal) override;
  uint32_t nextCalibrationNumber() override;
};

class FreeRtosLock : public aq::ILock {
 public:
  void init() { mutex_ = xSemaphoreCreateMutex(); }
  void lock() override { xSemaphoreTake(mutex_, portMAX_DELAY); }
  void unlock() override { xSemaphoreGive(mutex_); }

 private:
  SemaphoreHandle_t mutex_ = nullptr;
};

// HTTPS (or plain HTTP for a LAN bring-up test) to the backend (C6).
class HttpTransport : public aq::ITransport {
 public:
  HttpTransport(const char* baseUrl, const char* token, const char* rootCa);
  void begin();
  bool connected() override;
  aq::HttpResult postJson(const char* path, const char* body) override;

 private:
  String base_;
  String authHeader_;
  const char* rootCa_;
  bool tls_ = true;
  WiFiClientSecure secure_;
  WiFiClient plain_;
  HTTPClient http_;
};

// 16x2 I2C LCD (C3). Writes only when the text changed.
class LcdDisplay {
 public:
  void begin(uint8_t sda, uint8_t scl, uint8_t addr1, uint8_t addr2);
  void show(const aq::LcdLines& lines);
  bool present() const { return lcd_ != nullptr; }

 private:
  LiquidCrystal_I2C* lcd_ = nullptr;
  char shown_[2][aq::kLcdCols + 1] = {{0}, {0}};
};
