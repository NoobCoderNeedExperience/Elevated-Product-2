// Native unit tests of the device core. Run with `pio test -e native`, or
// `make -C firmware test` where PlatformIO is not installed.
#include <unity.h>

#include <cmath>
#include <cstring>
#include <string>

#include "cli.h"
#include "device_app.h"
#include "fakes.h"
#include "iso_time.h"
#include "lcd_format.h"
#include "ph_calibration.h"
#include "reading_builder.h"
#include "reading_queue.h"
#include "sample_validation.h"
#include "uplink.h"

using namespace aq;

void setUp(void) {}
void tearDown(void) {}

static bool contains(const std::string& s, const char* part) { return s.find(part) != std::string::npos; }

// ---------------------------------------------------------------- time
void test_iso_time_formats_utc(void) {
  char buf[32];
  formatIsoUtc(0, buf, sizeof(buf));
  TEST_ASSERT_EQUAL_STRING("1970-01-01T00:00:00Z", buf);
  formatIsoUtc(1796281200, buf, sizeof(buf));
  TEST_ASSERT_EQUAL_STRING("2026-12-03T07:00:00Z", buf);
  formatIsoUtc(1835481599, buf, sizeof(buf));
  TEST_ASSERT_EQUAL_STRING("2028-02-29T23:59:59Z", buf);
}

// ---------------------------------------------------------------- validation (DEV-FR-04..07)
void test_temperature_validation(void) {
  TEST_ASSERT_TRUE(validateTemperature(26.2f, 1).status == SensorStatus::Ok);
  Sample s = validateTemperature(-127.0f, 1);
  TEST_ASSERT_TRUE(s.status == SensorStatus::Error);
  TEST_ASSERT_EQUAL_STRING(err::SENSOR_DISCONNECTED, s.errorCode);
  TEST_ASSERT_EQUAL_STRING(err::POWER_ON_VALUE, validateTemperature(85.0f, 1).errorCode);
  TEST_ASSERT_EQUAL_STRING(err::OUT_OF_RANGE, validateTemperature(-1.0f, 1).errorCode);
  TEST_ASSERT_EQUAL_STRING(err::OUT_OF_RANGE, validateTemperature(50.1f, 1).errorCode);
  TEST_ASSERT_TRUE(validateTemperature(0.0f, 1).status == SensorStatus::Ok);
  TEST_ASSERT_TRUE(validateTemperature(50.0f, 1).status == SensorStatus::Ok);
  TEST_ASSERT_EQUAL_STRING(err::READ_TIMEOUT, validateTemperature(NAN, 1).errorCode);
}

void test_ph_validation(void) {
  PhCalibration cal = defaultPhCalibration();
  TEST_ASSERT_TRUE(validatePh(true, 1478.0f, 5.0f, cal, NAN, 1).status == SensorStatus::Ok);
  TEST_ASSERT_EQUAL_STRING(err::SENSOR_DISCONNECTED, validatePh(true, 10.0f, 2.0f, cal, NAN, 1).errorCode);
  TEST_ASSERT_EQUAL_STRING(err::ADC_SATURATED, validatePh(true, 3100.0f, 2.0f, cal, NAN, 1).errorCode);
  TEST_ASSERT_EQUAL_STRING(err::UNSTABLE_SIGNAL, validatePh(true, 1500.0f, 400.0f, cal, NAN, 1).errorCode);
  TEST_ASSERT_EQUAL_STRING(err::READ_TIMEOUT, validatePh(false, 1500.0f, 1.0f, cal, NAN, 1).errorCode);
  TEST_ASSERT_EQUAL_STRING(err::OUT_OF_RANGE, checkPhValue(15.0f, 1).errorCode);
  TEST_ASSERT_EQUAL_STRING(err::OUT_OF_RANGE, checkPhValue(-0.5f, 1).errorCode);
}

// ---------------------------------------------------------------- calibration (DEV-FR-02, DEV-NFR-02)
void test_default_calibration_reads_7_at_midscale(void) {
  PhCalibration cal = defaultPhCalibration();
  const float mv7 = 2500.0f * 6.8f / 11.5f;
  TEST_ASSERT_FLOAT_WITHIN(0.01, 7.0, phFromMillivolts(cal, mv7, NAN));
  TEST_ASSERT_EQUAL(0, cal.points);
  TEST_ASSERT_EQUAL_STRING("ph-cal-default", cal.id);
}

void test_two_point_calibration_recovers_line(void) {
  // A probe that gives 1520 mV at 6.86 and 1830 mV at 4.01.
  PhCalibrator c;
  TEST_ASSERT_TRUE(c.addPoint(6.86f, 1520.0f) == CalResult::Ok);
  TEST_ASSERT_TRUE(c.addPoint(4.01f, 1830.0f) == CalResult::Ok);
  PhCalibration cal;
  TEST_ASSERT_TRUE(c.fit(cal, 25.0f) == CalResult::Ok);
  TEST_ASSERT_FLOAT_WITHIN(0.005, 6.86, phFromMillivolts(cal, 1520.0f, NAN));
  TEST_ASSERT_FLOAT_WITHIN(0.005, 4.01, phFromMillivolts(cal, 1830.0f, NAN));
  TEST_ASSERT_EQUAL(2, cal.points);
  // At the calibration temperature compensation changes nothing.
  TEST_ASSERT_FLOAT_WITHIN(0.005, 6.86, phFromMillivolts(cal, 1520.0f, 25.0f));
  TEST_ASSERT_FLOAT_WITHIN(1.0, -108.77, slopeMvPerPh(cal));
}

void test_three_point_calibration_within_spec(void) {
  // Slightly non-linear probe; least squares must stay within 0.2 pH (DEV-NFR-02).
  PhCalibrator c;
  c.addPoint(4.01f, 1832.0f);
  c.addPoint(6.86f, 1520.0f);
  c.addPoint(9.18f, 1270.0f);
  PhCalibration cal;
  TEST_ASSERT_TRUE(c.fit(cal, 25.0f) == CalResult::Ok);
  TEST_ASSERT_FLOAT_WITHIN(0.2, 4.01, phFromMillivolts(cal, 1832.0f, NAN));
  TEST_ASSERT_FLOAT_WITHIN(0.2, 6.86, phFromMillivolts(cal, 1520.0f, NAN));
  TEST_ASSERT_FLOAT_WITHIN(0.2, 9.18, phFromMillivolts(cal, 1270.0f, NAN));
  TEST_ASSERT_EQUAL(3, cal.points);
}

void test_calibration_rejects_bad_input(void) {
  PhCalibrator c;
  TEST_ASSERT_TRUE(c.addPoint(7.00f, 1500.0f) == CalResult::NotStandardBuffer);
  c.addPoint(6.86f, 1500.0f);
  PhCalibration cal;
  TEST_ASSERT_TRUE(c.fit(cal, 25.0f) == CalResult::NotEnoughPoints);
  c.addPoint(4.01f, 1505.0f);  // dead probe: no voltage change
  TEST_ASSERT_TRUE(c.fit(cal, 25.0f) == CalResult::VoltageSpanTooSmall);
  c.addPoint(4.01f, 1830.0f);  // replacing a point keeps 2 points
  TEST_ASSERT_EQUAL(2, (int)c.count());
  TEST_ASSERT_TRUE(c.fit(cal, 25.0f) == CalResult::Ok);
}

void test_calibration_id_format(void) {
  char id[32];
  makeCalibrationId(id, sizeof(id), 1797033600, 0, 3);
  TEST_ASSERT_EQUAL_STRING("ph-cal-20261212-3", id);
  makeCalibrationId(id, sizeof(id), -1, 125000, 4);
  TEST_ASSERT_EQUAL_STRING("ph-cal-u125-4", id);
}

// ---------------------------------------------------------------- reading JSON (Contract 1)
static DeviceIdentity ident() { return DeviceIdentity{"dev-01", "tank-01", "a1b2c3"}; }

void test_reading_json_ok_values(void) {
  Reading r;
  r.seq = 42;
  r.uptimeMs = 1042000;
  r.measuredAtEpochS = 1796281200;
  r.temperature.status = SensorStatus::Ok;
  r.temperature.value = 26.2f;
  r.temperature.errorCode = nullptr;
  r.ph.status = SensorStatus::Ok;
  r.ph.value = 7.1f;
  r.ph.errorCode = nullptr;
  std::strcpy(r.calibrationId, "ph-cal-20261212-1");
  const std::string j = readingToJson(r, ident());
  TEST_ASSERT_EQUAL_STRING(
      "{\"schema_version\":1,\"message_id\":\"dev-01-a1b2c3-42\",\"device_id\":\"dev-01\",\"tank_id\":\"tank-01\","
      "\"uptime_ms\":1042000,\"measured_at\":\"2026-12-03T07:00:00Z\","
      "\"temperature\":{\"value\":26.20,\"unit\":\"degC\",\"status\":\"ok\",\"error_code\":null},"
      "\"ph\":{\"value\":7.100,\"unit\":\"pH\",\"status\":\"ok\",\"error_code\":null,\"calibration_id\":\"ph-cal-20261212-1\"}}",
      j.c_str());
  TEST_ASSERT_TRUE(readingToJson(r, ident()) == j);  // deterministic for resends
  const std::string path = readingsPath(ident());
  TEST_ASSERT_EQUAL_STRING("/api/v1/devices/dev-01/readings", path.c_str());
}

void test_reading_json_errors_are_null_never_zero(void) {
  Reading r;
  r.seq = 1;
  r.uptimeMs = 15000;
  r.measuredAtEpochS = -1;
  r.temperature.status = SensorStatus::Error;
  r.temperature.value = 0.0f;
  r.temperature.errorCode = err::SENSOR_DISCONNECTED;
  r.ph.status = SensorStatus::Missing;
  r.ph.errorCode = err::SENSOR_NOT_CONFIGURED;
  const std::string j = readingToJson(r, ident());
  TEST_ASSERT_TRUE(contains(j, "\"measured_at\":null"));
  TEST_ASSERT_TRUE(contains(j, "\"temperature\":{\"value\":null,\"unit\":\"degC\",\"status\":\"error\",\"error_code\":\"SENSOR_DISCONNECTED\"}"));
  TEST_ASSERT_TRUE(contains(j, "\"status\":\"missing\",\"error_code\":\"SENSOR_NOT_CONFIGURED\",\"calibration_id\":\"ph-cal-default\""));
  TEST_ASSERT_FALSE(contains(j, "\"value\":0"));
}

void test_sample_window(void) {
  SampleWindow w;
  TEST_ASSERT_EQUAL_STRING(err::READ_TIMEOUT, w.toField(true).errorCode);
  TEST_ASSERT_TRUE(w.toField(false).status == SensorStatus::Missing);
  w.add(validateTemperature(26.0f, 1));
  w.add(validateTemperature(26.4f, 2));
  SensorField f = w.toField(true);
  TEST_ASSERT_TRUE(f.status == SensorStatus::Ok);
  TEST_ASSERT_FLOAT_WITHIN(0.001, 26.2, f.value);
  w.add(validateTemperature(-127.0f, 3));  // newest sample failed: report the error
  f = w.toField(true);
  TEST_ASSERT_TRUE(f.status == SensorStatus::Error);
  TEST_ASSERT_EQUAL_STRING(err::SENSOR_DISCONNECTED, f.errorCode);
}

// ---------------------------------------------------------------- queue (DEV-FR-12)
void test_queue_overflow_drops_oldest(void) {
  static NoLock lock;
  static ReadingQueue q(lock);
  for (uint32_t i = 1; i <= ReadingQueue::kCapacity + 5; ++i) {
    Reading r;
    r.seq = i;
    q.push(r);
  }
  TEST_ASSERT_EQUAL((int)ReadingQueue::kCapacity, (int)q.size());
  TEST_ASSERT_EQUAL(5u, q.droppedCount());
  Reading r;
  TEST_ASSERT_TRUE(q.peekOldest(r));
  TEST_ASSERT_EQUAL(6u, r.seq);
  TEST_ASSERT_FALSE(q.popIfOldest(5));
  TEST_ASSERT_TRUE(q.popIfOldest(6));
}

// ---------------------------------------------------------------- LCD (DEV-FR-14..16)
void test_lcd_layouts_are_16_chars(void) {
  DisplayState d;
  d.tempState = ValueState::Value;
  d.tempC = 26.24f;
  d.phState = ValueState::Value;
  d.phValue = 7.104f;
  d.wifiConnected = true;
  d.timeSynced = true;
  LcdLines l = formatLcd(d);
  TEST_ASSERT_EQUAL_STRING("TEMP 26.2C    W+", l.line1);
  TEST_ASSERT_EQUAL_STRING("PH 7.10         ", l.line2);

  d.tempState = ValueState::Invalid;
  d.phState = ValueState::Invalid;
  d.wifiConnected = false;
  d.queued = 12;
  l = formatLcd(d);
  TEST_ASSERT_EQUAL_STRING("TEMP INVALID  W-", l.line1);
  TEST_ASSERT_EQUAL_STRING("PH INVALID   Q12", l.line2);

  d.tempState = ValueState::Stale;
  d.phState = ValueState::Stale;
  d.queued = 4000;
  l = formatLcd(d);
  TEST_ASSERT_EQUAL_STRING("TEMP STALE    W-", l.line1);
  TEST_ASSERT_EQUAL_STRING("PH STALE    Q999", l.line2);

  d.queued = 0;
  d.timeSynced = false;
  d.tempState = ValueState::Waiting;
  d.phState = ValueState::Waiting;
  l = formatLcd(d);
  TEST_ASSERT_EQUAL_STRING("TEMP --.-C    W-", l.line1);
  TEST_ASSERT_EQUAL_STRING("PH --.--    NTP?", l.line2);
  TEST_ASSERT_EQUAL(16, (int)std::strlen(l.line1));
  TEST_ASSERT_EQUAL(16, (int)std::strlen(l.line2));
}

// ---------------------------------------------------------------- device app
struct Rig {
  fakes::Clock clock;
  fakes::Temp temp;
  fakes::Ph ph;
  fakes::CalStore store;
  ReadingQueue* queue;
  DeviceApp* app;
  Rig() {
    static NoLock lock;
    static ReadingQueue q(lock);
    while (q.size()) {
      Reading r;
      q.peekOldest(r);
      q.popIfOldest(r.seq);
    }
    queue = &q;
    DeviceConfig cfg;
    cfg.id = ident();
    app = new DeviceApp(cfg, temp, ph, clock, store, *queue);
    app->begin();
  }
  ~Rig() { delete app; }
  void run(uint64_t ms) {
    const uint64_t end = clock.now + ms;
    while (clock.now < end) {
      clock.now += 50;
      app->tick();
    }
  }
  Reading popOldest() {
    Reading r;
    queue->peekOldest(r);
    queue->popIfOldest(r.seq);
    return r;
  }
};

void test_samples_once_per_second(void) {  // DEV-FR-01
  Rig rig;
  rig.run(61000);
  TEST_ASSERT_TRUE(rig.app->temperatureSampleCount() >= 60);
}

void test_one_reading_every_15s(void) {  // DEV-FR-08: 40 readings in 10 minutes
  Rig rig;
  rig.run(600000);
  TEST_ASSERT_EQUAL(40, (int)rig.queue->size());
  Reading a = rig.popOldest();
  Reading b = rig.popOldest();
  TEST_ASSERT_EQUAL(15000, (int)(b.uptimeMs - a.uptimeMs));
  TEST_ASSERT_TRUE(a.temperature.status == SensorStatus::Ok);
  TEST_ASSERT_FLOAT_WITHIN(0.01, 26.2, a.temperature.value);
  TEST_ASSERT_EQUAL_STRING("ph-cal-default", a.calibrationId);  // DEV-FR-03
}

void test_unplugged_temperature_keeps_ph(void) {  // DEV-FR-05, 06 / HW-04
  Rig rig;
  rig.temp.value = -127.0f;
  rig.run(15000);
  Reading r = rig.popOldest();
  TEST_ASSERT_TRUE(r.temperature.status == SensorStatus::Error);
  TEST_ASSERT_EQUAL_STRING(err::SENSOR_DISCONNECTED, r.temperature.errorCode);
  TEST_ASSERT_TRUE(r.ph.status == SensorStatus::Ok);
  const std::string j = readingToJson(r, ident());
  TEST_ASSERT_TRUE(contains(j, "\"temperature\":{\"value\":null"));
}

void test_injected_out_of_range(void) {  // DEV-FR-07
  Rig rig;
  Injection t;
  t.mode = InjectMode::Value;
  t.value = -1.0f;
  rig.app->injectTemperature(t);
  Injection p;
  p.mode = InjectMode::Value;
  p.value = 15.0f;
  rig.app->injectPh(p);
  rig.run(15000);
  Reading r = rig.popOldest();
  TEST_ASSERT_EQUAL_STRING(err::OUT_OF_RANGE, r.temperature.errorCode);
  TEST_ASSERT_EQUAL_STRING(err::OUT_OF_RANGE, r.ph.errorCode);
}

void test_display_states(void) {  // DEV-FR-15: valid -> invalid -> stale -> recovered
  Rig rig;
  rig.run(5000);
  TEST_ASSERT_TRUE(rig.app->display(true).tempState == ValueState::Value);
  Injection e;
  e.mode = InjectMode::Error;
  rig.app->injectTemperature(e);
  rig.run(1100);
  TEST_ASSERT_TRUE(rig.app->display(true).tempState == ValueState::Invalid);
  Injection s;
  s.mode = InjectMode::Stale;
  rig.app->injectTemperature(s);
  rig.run(31000);
  TEST_ASSERT_TRUE(rig.app->display(true).tempState == ValueState::Stale);
  TEST_ASSERT_TRUE(rig.app->display(true).phState == ValueState::Value);  // pH unaffected
  Injection off;
  rig.app->injectTemperature(off);
  rig.run(2100);
  TEST_ASSERT_TRUE(rig.app->display(true).tempState == ValueState::Value);
  LcdLines l = formatLcd(rig.app->display(true));
  TEST_ASSERT_EQUAL_STRING("TEMP 26.2C    W+", l.line1);
}

void test_measured_at_null_until_ntp(void) {  // DEV-FR-09, 10
  Rig rig;
  rig.run(30000);
  rig.clock.synced = true;
  rig.run(15000);
  Reading a = rig.popOldest();
  Reading b = rig.popOldest();
  Reading c = rig.popOldest();
  TEST_ASSERT_TRUE(a.measuredAtEpochS < 0);
  TEST_ASSERT_TRUE(b.measuredAtEpochS < 0);
  TEST_ASSERT_TRUE(b.uptimeMs > a.uptimeMs);
  TEST_ASSERT_TRUE(c.measuredAtEpochS == 1797033600 + 45);
  TEST_ASSERT_TRUE(contains(readingToJson(a, ident()), "\"measured_at\":null"));
  TEST_ASSERT_TRUE(contains(readingToJson(c, ident()), "\"measured_at\":\"2026-12-12T00:00:45Z\""));
}

void test_calibration_through_cli(void) {  // UC-7
  Rig rig;
  rig.clock.synced = true;
  char out[256];
  rig.ph.mv = 1520.0f;
  rig.run(6000);
  handleCommand("cal point 6.86", *rig.app, 0, out, sizeof(out));
  TEST_ASSERT_TRUE(std::strncmp(out, "recorded pH 6.86", 16) == 0);
  rig.ph.mv = 1830.0f;
  rig.run(11000);
  handleCommand("CAL POINT 4.01", *rig.app, 0, out, sizeof(out));
  handleCommand("cal save", *rig.app, 0, out, sizeof(out));
  TEST_ASSERT_TRUE(contains(out, "saved ph-cal-20261212-1"));
  TEST_ASSERT_TRUE(rig.store.has);
  TEST_ASSERT_EQUAL_STRING("ph-cal-20261212-1", rig.app->calibration().id);
  rig.ph.mv = 1520.0f;
  rig.run(31000);  // one full 15 s window with the probe in the 6.86 buffer
  Reading last;
  while (rig.queue->size()) last = rig.popOldest();
  TEST_ASSERT_EQUAL_STRING("ph-cal-20261212-1", last.calibrationId);
  TEST_ASSERT_FLOAT_WITHIN(0.1, 6.86, last.ph.value);  // DEV-FR-02 test condition
  handleCommand("cal point 7", *rig.app, 0, out, sizeof(out));
  TEST_ASSERT_TRUE(contains(out, "error"));
  TEST_ASSERT_TRUE(handleCommand("reboot", *rig.app, 0, out, sizeof(out)) == CliAction::Reboot);
  handleCommand("inject temp stale", *rig.app, 0, out, sizeof(out));
  TEST_ASSERT_EQUAL_STRING("inject temp stale", out);
}

// ---------------------------------------------------------------- uplink (DEV-FR-08, 11, 12, 13)
void test_http_classification(void) {
  TEST_ASSERT_TRUE(classifyHttpStatus(201) == SendAction::Delivered);
  TEST_ASSERT_TRUE(classifyHttpStatus(200) == SendAction::Delivered);
  TEST_ASSERT_TRUE(classifyHttpStatus(409) == SendAction::DropConflict);
  TEST_ASSERT_TRUE(classifyHttpStatus(400) == SendAction::DropRejected);
  TEST_ASSERT_TRUE(classifyHttpStatus(401) == SendAction::RetryAuth);
  TEST_ASSERT_TRUE(classifyHttpStatus(503) == SendAction::RetryLater);
  TEST_ASSERT_TRUE(classifyHttpStatus(-1) == SendAction::RetryLater);
  TEST_ASSERT_EQUAL(0u, backoffMs(0));
  TEST_ASSERT_EQUAL(2000u, backoffMs(1));
  TEST_ASSERT_EQUAL(8000u, backoffMs(3));
  TEST_ASSERT_EQUAL(60000u, backoffMs(20));
}

void test_outage_backfill_resends_identical_bodies(void) {  // HW-02
  Rig rig;
  rig.clock.synced = true;
  fakes::Transport net;
  DeviceIdentity id = ident();
  Uplink up(*rig.queue, net, rig.clock, id);
  auto runBoth = [&](uint64_t ms) {
    const uint64_t end = rig.clock.now + ms;
    while (rig.clock.now < end) {
      rig.clock.now += 50;
      rig.app->tick();
      up.tick();
    }
  };
  runBoth(30000);
  TEST_ASSERT_EQUAL(2u, up.stats().delivered);
  // First attempt during a flaky moment fails, then Wi-Fi goes away for 3 min.
  net.answers = {-1};
  runBoth(15000);
  const std::string firstAttempt = net.bodies.back();
  net.up = false;
  runBoth(180000);
  TEST_ASSERT_EQUAL(13, (int)rig.queue->size());
  net.up = true;
  runBoth(20000);
  TEST_ASSERT_EQUAL(0, (int)rig.queue->size());
  TEST_ASSERT_EQUAL(16u, up.stats().delivered);
  // The reading that failed was resent byte-for-byte (same message_id).
  int sameBody = 0;
  for (const std::string& b : net.bodies) sameBody += (b == firstAttempt) ? 1 : 0;
  TEST_ASSERT_EQUAL(2, sameBody);
  TEST_ASSERT_EQUAL_STRING("/api/v1/devices/dev-01/readings", net.lastPath.c_str());
}

void test_auth_failure_keeps_reading(void) {
  Rig rig;
  fakes::Transport net;
  net.answers = {401};
  DeviceIdentity id = ident();
  Uplink up(*rig.queue, net, rig.clock, id);
  rig.run(15000);
  TEST_ASSERT_TRUE(up.tick());
  TEST_ASSERT_EQUAL(1, (int)rig.queue->size());
  TEST_ASSERT_FALSE(up.tick());  // waits 60 s before retrying
  rig.clock.now += 60001;
  TEST_ASSERT_TRUE(up.tick());
  TEST_ASSERT_EQUAL(0, (int)rig.queue->size());
  net.answers = {409};
  rig.run(15000);
  up.tick();
  TEST_ASSERT_EQUAL(1u, up.stats().conflicts);
  TEST_ASSERT_EQUAL(0, (int)rig.queue->size());
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_iso_time_formats_utc);
  RUN_TEST(test_temperature_validation);
  RUN_TEST(test_ph_validation);
  RUN_TEST(test_default_calibration_reads_7_at_midscale);
  RUN_TEST(test_two_point_calibration_recovers_line);
  RUN_TEST(test_three_point_calibration_within_spec);
  RUN_TEST(test_calibration_rejects_bad_input);
  RUN_TEST(test_calibration_id_format);
  RUN_TEST(test_reading_json_ok_values);
  RUN_TEST(test_reading_json_errors_are_null_never_zero);
  RUN_TEST(test_sample_window);
  RUN_TEST(test_queue_overflow_drops_oldest);
  RUN_TEST(test_lcd_layouts_are_16_chars);
  RUN_TEST(test_samples_once_per_second);
  RUN_TEST(test_one_reading_every_15s);
  RUN_TEST(test_unplugged_temperature_keeps_ph);
  RUN_TEST(test_injected_out_of_range);
  RUN_TEST(test_display_states);
  RUN_TEST(test_measured_at_null_until_ntp);
  RUN_TEST(test_calibration_through_cli);
  RUN_TEST(test_http_classification);
  RUN_TEST(test_outage_backfill_resends_identical_bodies);
  RUN_TEST(test_auth_failure_keeps_reading);
  return UNITY_END();
}
