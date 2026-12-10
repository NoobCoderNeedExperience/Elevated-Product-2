#include "hal_esp32.h"

#include <Wire.h>
#include <esp_sntp.h>
#include <esp_timer.h>
#include <time.h>

#include <algorithm>
#include <cmath>
#include <cstring>

#include "iso_time.h"

// ------------------------------------------------------------ DS18B20
Ds18b20Sensor::Ds18b20Sensor(uint8_t pin) : oneWire_(pin), bus_(&oneWire_) {}

bool Ds18b20Sensor::begin() {
  lastSearchMs_ = millis();
  bus_.begin();
  found_ = bus_.getAddress(address_, 0);
  if (found_) {
    bus_.setResolution(address_, 12);  // 0.0625 degC, 750 ms conversion
    bus_.setWaitForConversion(false);  // never block
    bus_.setCheckForConversion(true);
  }
  requested_ = false;
  return found_;
}

void Ds18b20Sensor::requestConversion() {
  if (!found_) {
    // Probe unplugged: look for it again every 5 s, so a re-plugged probe is
    // picked up without a restart.
    if (millis() - lastSearchMs_ > 5000) begin();
    if (!found_) return;
  }
  bus_.requestTemperaturesByAddress(address_);
  requested_ = true;
}

float Ds18b20Sensor::readCelsius() {
  if (!found_) return aq::kTempDisconnected;
  if (!requested_ || !bus_.isConversionComplete()) return NAN;
  const float c = bus_.getTempC(address_);
  if (c <= DEVICE_DISCONNECTED_C) found_ = false;
  return c;
}

// ------------------------------------------------------------ pH ADC
void PhAdcSensor::begin() {
  analogReadResolution(12);
  analogSetPinAttenuation(pin_, ADC_11db);  // 0 .. ~3.1 V
}

bool PhAdcSensor::readMillivolts(float& medianMv, float& spreadMv) {
  constexpr int kN = 21;
  uint32_t v[kN];
  for (int i = 0; i < kN; ++i) {
    v[i] = analogReadMilliVolts(pin_);  // uses the factory ADC calibration
    delayMicroseconds(300);
  }
  std::sort(v, v + kN);
  medianMv = static_cast<float>(v[kN / 2]);
  spreadMv = static_cast<float>(v[kN - 3] - v[2]);  // ignore the 2 extremes each side
  return true;
}

// ------------------------------------------------------------ clock / NTP
static volatile bool gSntpSynced = false;

static void onTimeSync(struct timeval*) { gSntpSynced = true; }

void Esp32Clock::begin(const char* s1, const char* s2, const char* s3) {
  sntp_set_time_sync_notification_cb(onTimeSync);
  configTime(0, 0, s1, s2, s3);  // UTC (SYS-NFR-08)
}

uint64_t Esp32Clock::uptimeMs() { return static_cast<uint64_t>(esp_timer_get_time() / 1000LL); }

bool Esp32Clock::timeSynced() { return gSntpSynced && time(nullptr) >= aq::kMinValidEpochS; }

int64_t Esp32Clock::epochSeconds() { return static_cast<int64_t>(time(nullptr)); }

// ------------------------------------------------------------ NVS calibration
namespace {
constexpr const char* kNs = "phcal";
constexpr uint32_t kMagic = 0xA0CA1B01;
struct StoredCal {
  uint32_t magic;
  aq::PhCalibration cal;
};
}  // namespace

bool NvsCalibrationStore::load(aq::PhCalibration& out) {
  Preferences p;
  if (!p.begin(kNs, true)) return false;
  StoredCal s{};
  const size_t n = p.getBytes("cal", &s, sizeof(s));
  p.end();
  if (n != sizeof(s) || s.magic != kMagic || s.cal.slope == 0.0f) return false;
  s.cal.id[sizeof(s.cal.id) - 1] = '\0';
  out = s.cal;
  return true;
}

bool NvsCalibrationStore::save(const aq::PhCalibration& cal) {
  Preferences p;
  if (!p.begin(kNs, false)) return false;
  StoredCal s{kMagic, cal};
  const bool ok = p.putBytes("cal", &s, sizeof(s)) == sizeof(s);
  p.end();
  return ok;
}

uint32_t NvsCalibrationStore::nextCalibrationNumber() {
  Preferences p;
  if (!p.begin(kNs, false)) return 1;
  const uint32_t n = p.getUInt("n", 0) + 1;
  p.putUInt("n", n);
  p.end();
  return n;
}

// ------------------------------------------------------------ HTTP(S)
HttpTransport::HttpTransport(const char* baseUrl, const char* token, const char* rootCa)
    : base_(baseUrl), authHeader_(String("Bearer ") + token), rootCa_(rootCa) {}

void HttpTransport::begin() {
  while (base_.endsWith("/")) base_.remove(base_.length() - 1);
  tls_ = base_.startsWith("https://");
  if (tls_) secure_.setCACert(rootCa_);
  secure_.setHandshakeTimeout(10);
  http_.setReuse(true);
  http_.setConnectTimeout(5000);
  http_.setTimeout(8000);
}

bool HttpTransport::connected() { return WiFi.status() == WL_CONNECTED; }

aq::HttpResult HttpTransport::postJson(const char* path, const char* body) {
  aq::HttpResult r;
  const String url = base_ + path;
  const bool ok = tls_ ? http_.begin(secure_, url) : http_.begin(plain_, url);
  if (!ok) {
    r.status = -1;
    return r;
  }
  http_.addHeader("Content-Type", "application/json");
  http_.addHeader("Authorization", authHeader_);
  r.status = http_.POST(reinterpret_cast<uint8_t*>(const_cast<char*>(body)), std::strlen(body));
  http_.end();
  return r;
}

// ------------------------------------------------------------ LCD
void LcdDisplay::begin(uint8_t sda, uint8_t scl, uint8_t addr1, uint8_t addr2) {
  Wire.begin(sda, scl);
  uint8_t found = 0;
  for (uint8_t a : {addr1, addr2}) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      found = a;
      break;
    }
  }
  if (!found) return;  // no LCD: the device keeps measuring and sending
  lcd_ = new LiquidCrystal_I2C(found, aq::kLcdCols, 2);
  lcd_->init();
  lcd_->backlight();
  lcd_->clear();
}

void LcdDisplay::show(const aq::LcdLines& lines) {
  if (!lcd_) return;
  const char* rows[2] = {lines.line1, lines.line2};
  for (uint8_t i = 0; i < 2; ++i) {
    if (std::strcmp(shown_[i], rows[i]) != 0) {
      lcd_->setCursor(0, i);
      lcd_->print(rows[i]);  // always 16 chars, overwrites the old text
      std::strncpy(shown_[i], rows[i], aq::kLcdCols);
      shown_[i][aq::kLcdCols] = '\0';
    }
  }
}
