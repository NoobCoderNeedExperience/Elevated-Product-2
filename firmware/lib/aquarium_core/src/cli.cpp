#include "cli.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace aq {

namespace {

constexpr const char* kHelp =
    "commands: status | cal show | cal point <4.01|6.86|9.18> | cal save | cal clear | cal default |"
    " inject <temp|ph> <value|error|stale|off> | log samples <on|off> | reboot";

// Splits into at most 4 lowercase tokens.
size_t tokenize(const char* line, char tokens[4][24]) {
  size_t n = 0;
  const char* p = line;
  while (*p && n < 4) {
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') ++p;
    if (!*p) break;
    size_t len = 0;
    while (*p && *p != ' ' && *p != '\t' && *p != '\r' && *p != '\n') {
      if (len < 23) {
        char c = *p;
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
        tokens[n][len++] = c;
      }
      ++p;
    }
    tokens[n][len] = '\0';
    ++n;
  }
  return n;
}

bool parseFloat(const char* s, float& out) {
  char* end = nullptr;
  const double v = std::strtod(s, &end);
  if (end == s || *end != '\0' || !std::isfinite(v)) return false;
  out = static_cast<float>(v);
  return true;
}

const char* sampleText(const Sample& s, char* buf, size_t len, const char* fmt) {
  if (s.status == SensorStatus::Ok) {
    std::snprintf(buf, len, fmt, static_cast<double>(s.value));
  } else {
    std::snprintf(buf, len, "%s(%s)", statusName(s.status), s.errorCode ? s.errorCode : "-");
  }
  return buf;
}

}  // namespace

CliAction handleCommand(const char* line, DeviceApp& app, size_t queued, char* out, size_t outLen) {
  char t[4][24] = {{0}};
  const size_t n = tokenize(line, t);
  if (n == 0) {
    out[0] = '\0';
    return CliAction::None;
  }

  if (std::strcmp(t[0], "help") == 0) {
    std::snprintf(out, outLen, "%s", kHelp);
    return CliAction::None;
  }

  if (std::strcmp(t[0], "status") == 0) {
    char a[40], b[40];
    std::snprintf(out, outLen, "temp=%s ph=%s pin=%.0fmV queued=%u readings=%lu cal=%s",
                  sampleText(app.lastTemperatureSample(), a, sizeof(a), "%.2fC"),
                  sampleText(app.lastPhSample(), b, sizeof(b), "%.3f"),
                  static_cast<double>(app.lastPhMillivolts()), static_cast<unsigned>(queued),
                  static_cast<unsigned long>(app.readingsCreated()), app.calibration().id);
    return CliAction::None;
  }

  if (std::strcmp(t[0], "cal") == 0 && n >= 2) {
    if (std::strcmp(t[1], "show") == 0) {
      const PhCalibration& c = app.calibration();
      int w = std::snprintf(out, outLen, "id=%s points=%u slope=%.2fmV/pH at %.1fC; recorded:", c.id,
                            static_cast<unsigned>(c.points), static_cast<double>(slopeMvPerPh(c)),
                            static_cast<double>(c.tempC));
      for (size_t i = 0; i < app.calibrator().count() && w > 0 && static_cast<size_t>(w) < outLen; ++i) {
        w += std::snprintf(out + w, outLen - static_cast<size_t>(w), " pH%.2f=%.0fmV",
                           static_cast<double>(app.calibrator().bufferAt(i)),
                           static_cast<double>(app.calibrator().mvAt(i)));
      }
      return CliAction::None;
    }
    if (std::strcmp(t[1], "point") == 0 && n >= 3) {
      float buffer = 0;
      if (!parseFloat(t[2], buffer)) {
        std::snprintf(out, outLen, "error: buffer must be a number");
        return CliAction::None;
      }
      bool ok = false;
      const float mv = app.recentPhMillivolts(ok);
      if (!ok) {
        std::snprintf(out, outLen, "error: wait until the pH reading is stable (need 5 good samples)");
        return CliAction::None;
      }
      const CalResult r = app.calibrationAddPoint(buffer);
      if (r != CalResult::Ok) {
        std::snprintf(out, outLen, "error: %s", calResultMessage(r));
      } else {
        std::snprintf(out, outLen, "recorded pH %.2f at %.0f mV (%u point(s))", static_cast<double>(buffer),
                      static_cast<double>(mv), static_cast<unsigned>(app.calibrator().count()));
      }
      return CliAction::None;
    }
    if (std::strcmp(t[1], "save") == 0) {
      const CalResult r = app.calibrationSave();
      if (r != CalResult::Ok) {
        std::snprintf(out, outLen, "error: %s", calResultMessage(r));
      } else {
        std::snprintf(out, outLen, "saved %s (slope %.2f mV/pH). Record the check on the website Settings page.",
                      app.calibration().id, static_cast<double>(slopeMvPerPh(app.calibration())));
      }
      return CliAction::None;
    }
    if (std::strcmp(t[1], "clear") == 0) {
      app.calibrationClearPoints();
      std::snprintf(out, outLen, "recorded points cleared");
      return CliAction::None;
    }
    if (std::strcmp(t[1], "default") == 0) {
      app.calibrationRestoreDefault();
      std::snprintf(out, outLen, "default calibration restored (%s)", app.calibration().id);
      return CliAction::None;
    }
  }

  if (std::strcmp(t[0], "inject") == 0 && n >= 3) {
    const bool temp = std::strcmp(t[1], "temp") == 0;
    const bool ph = std::strcmp(t[1], "ph") == 0;
    if (temp || ph) {
      Injection inj;
      if (std::strcmp(t[2], "off") == 0) {
        inj.mode = InjectMode::Off;
      } else if (std::strcmp(t[2], "error") == 0) {
        inj.mode = InjectMode::Error;
      } else if (std::strcmp(t[2], "stale") == 0) {
        inj.mode = InjectMode::Stale;
      } else if (parseFloat(t[2], inj.value)) {
        inj.mode = InjectMode::Value;
      } else {
        std::snprintf(out, outLen, "error: use a number, error, stale or off");
        return CliAction::None;
      }
      if (temp) app.injectTemperature(inj); else app.injectPh(inj);
      std::snprintf(out, outLen, "inject %s %s", t[1], t[2]);
      return CliAction::None;
    }
  }

  if (std::strcmp(t[0], "log") == 0 && n >= 3 && std::strcmp(t[1], "samples") == 0) {
    const bool on = std::strcmp(t[2], "on") == 0;
    std::snprintf(out, outLen, "sample log %s", on ? "on" : "off");
    return on ? CliAction::SamplesLogOn : CliAction::SamplesLogOff;
  }

  if (std::strcmp(t[0], "reboot") == 0) {
    std::snprintf(out, outLen, "rebooting");
    return CliAction::Reboot;
  }

  std::snprintf(out, outLen, "unknown command. %s", kHelp);
  return CliAction::None;
}

}  // namespace aq
