// Elevated Smart Aquarium — ESP32 sensor device firmware.
//
// Two FreeRTOS tasks keep sampling and networking apart (DEV-FR-01):
//   sensorTask (core 1): 1 Hz samples, a reading every 15 s, LCD, serial CLI
//   netTask    (core 0): Wi-Fi upkeep and delivery of queued readings
// The logic lives in lib/aquarium_core and is unit-tested on the PC.
#include <Arduino.h>
#include <WiFi.h>
#include <esp_system.h>
#include <esp_task_wdt.h>

#include <cstdio>

#include "cli.h"
#include "config.h"
#include "device_app.h"
#include "hal_esp32.h"
#include "lcd_format.h"
#include "reading_queue.h"
#include "root_ca.h"
#include "sample_validation.h"
#include "uplink.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "Copy firmware/include/secrets.h.example to firmware/include/secrets.h and fill it in (docs/bring-up.md)."
#endif

namespace {

char gBootId[7];
FreeRtosLock gQueueLock;
aq::ReadingQueue gQueue(gQueueLock);
Ds18b20Sensor gTemp(PIN_ONE_WIRE);
PhAdcSensor gPh(PIN_PH_ADC);
Esp32Clock gClock;
NvsCalibrationStore gCalStore;
HttpTransport gNet(API_BASE_URL, DEVICE_TOKEN, API_ROOT_CA);
LcdDisplay gLcd;
aq::DeviceApp* gApp = nullptr;
aq::Uplink* gUplink = nullptr;
volatile bool gWifiUp = false;
bool gLogSamples = true;

void logReading(const char* body, int status) {
  Serial.printf("[tx] %d %s\n", status, body);
}

const char* sampleText(const aq::Sample& s, char* buf, size_t len, const char* fmt) {
  if (s.status == aq::SensorStatus::Ok) {
    std::snprintf(buf, len, fmt, static_cast<double>(s.value));
  } else {
    std::snprintf(buf, len, "%s", s.errorCode ? s.errorCode : aq::statusName(s.status));
  }
  return buf;
}

// One line per 1 Hz sample: the DEV-FR-01 test counts these.
void logSample(const aq::DeviceApp& app, uint64_t now) {
  char t[32], p[32];
  Serial.printf("[s] t=%llu T=%s PH=%s pin=%.0fmV\n", static_cast<unsigned long long>(now),
                sampleText(app.lastTemperatureSample(), t, sizeof(t), "%.2f"),
                sampleText(app.lastPhSample(), p, sizeof(p), "%.3f"), static_cast<double>(app.lastPhMillivolts()));
}

void sensorTask(void*) {
  esp_task_wdt_add(nullptr);
  char line[96];
  size_t lineLen = 0;
  char answer[320];
  uint32_t lastLcdMs = 0;
  for (;;) {
    gApp->tick();
    if (gLogSamples && gApp->takeNewSampleFlag()) logSample(*gApp, gClock.uptimeMs());

    // LCD within 1 s of a change (DEV-NFR-04).
    if (millis() - lastLcdMs >= 200) {
      lastLcdMs = millis();
      gLcd.show(aq::formatLcd(gApp->display(gWifiUp)));
    }

    // Serial commands: calibration and fault injection.
    while (Serial.available()) {
      const char c = static_cast<char>(Serial.read());
      if (c == '\n' || c == '\r') {
        if (lineLen == 0) continue;
        line[lineLen] = '\0';
        lineLen = 0;
        const aq::CliAction a = aq::handleCommand(line, *gApp, gQueue.size(), answer, sizeof(answer));
        Serial.printf("> %s\n%s\n", line, answer);
        if (a == aq::CliAction::SamplesLogOn) gLogSamples = true;
        if (a == aq::CliAction::SamplesLogOff) gLogSamples = false;
        if (a == aq::CliAction::Reboot) {
          delay(200);
          esp_restart();
        }
      } else if (lineLen < sizeof(line) - 1) {
        line[lineLen++] = c;
      }
    }

    esp_task_wdt_reset();
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}

void netTask(void*) {
  esp_task_wdt_add(nullptr);
  uint32_t lastBeginMs = millis();
  wl_status_t lastStatus = WL_IDLE_STATUS;
  for (;;) {
    // Reconnect without a restart (DEV-FR-13).
    const wl_status_t st = WiFi.status();
    gWifiUp = st == WL_CONNECTED;
    if (st != lastStatus) {
      Serial.printf("[wifi] %s\n", st == WL_CONNECTED ? WiFi.localIP().toString().c_str() : "disconnected");
      lastStatus = st;
    }
    if (!gWifiUp && millis() - lastBeginMs > 20000) {
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
      lastBeginMs = millis();
    }
    gUplink->tick();
    esp_task_wdt_reset();
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}

}  // namespace

void setup() {
  Serial.begin(115200);
  delay(200);
  std::snprintf(gBootId, sizeof(gBootId), "%06lx", static_cast<unsigned long>(esp_random() & 0xFFFFFF));
  Serial.printf("\nElevated Smart Aquarium device %s (tank %s), boot %s, reset reason %d\n", DEVICE_ID, TANK_ID,
                gBootId, static_cast<int>(esp_reset_reason()));

  gQueueLock.init();
  gLcd.begin(PIN_I2C_SDA, PIN_I2C_SCL, LCD_ADDR_PRIMARY, LCD_ADDR_SECONDARY);
  if (!gLcd.present()) Serial.println("[lcd] not found at 0x27 or 0x3F");
  gPh.begin();

  WiFi.mode(WIFI_STA);
  WiFi.persistent(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  gClock.begin(NTP_SERVER_1, NTP_SERVER_2, NTP_SERVER_3);
  gNet.begin();

  static aq::DeviceConfig cfg;
  cfg.id = aq::DeviceIdentity{DEVICE_ID, TANK_ID, gBootId};
  cfg.temperatureEnabled = TEMP_SENSOR_ENABLED;
  cfg.phEnabled = PH_SENSOR_ENABLED;
  static aq::DeviceApp app(cfg, gTemp, gPh, gClock, gCalStore, gQueue);
  app.begin();
  gApp = &app;
  static aq::Uplink uplink(gQueue, gNet, gClock, cfg.id);
  uplink.setLogger(logReading);
  gUplink = &uplink;
  Serial.printf("[cal] %s, type 'help' for commands\n", app.calibration().id);

  esp_task_wdt_init(WATCHDOG_TIMEOUT_S, true);  // DEV-NFR-05
  xTaskCreatePinnedToCore(sensorTask, "sensor", 8192, nullptr, 2, nullptr, 1);
  xTaskCreatePinnedToCore(netTask, "net", 12288, nullptr, 1, nullptr, 0);
}

void loop() { vTaskDelete(nullptr); }
