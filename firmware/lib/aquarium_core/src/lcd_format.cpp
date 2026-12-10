#include "lcd_format.h"

#include <cstdio>
#include <cstring>

namespace aq {

namespace {

// Writes `left` padded to `leftWidth`, then `right` right-aligned so that the
// whole line is exactly 16 characters.
void compose(char* out, const char* left, const char* right) {
  char buf[kLcdCols + 1];
  std::memset(buf, ' ', kLcdCols);
  buf[kLcdCols] = '\0';
  size_t l = std::strlen(left);
  if (l > kLcdCols) l = kLcdCols;
  std::memcpy(buf, left, l);
  size_t r = std::strlen(right);
  if (r > kLcdCols - l) r = kLcdCols - l;
  std::memcpy(buf + kLcdCols - r, right, r);
  std::memcpy(out, buf, kLcdCols + 1);
}

}  // namespace

LcdLines formatLcd(const DisplayState& s) {
  LcdLines lines;
  char left[kLcdCols + 1];
  char right[8];

  switch (s.tempState) {
    case ValueState::Value: std::snprintf(left, sizeof(left), "TEMP %.1fC", static_cast<double>(s.tempC)); break;
    case ValueState::Invalid: std::snprintf(left, sizeof(left), "TEMP INVALID"); break;
    case ValueState::Stale: std::snprintf(left, sizeof(left), "TEMP STALE"); break;
    default: std::snprintf(left, sizeof(left), "TEMP --.-C"); break;
  }
  compose(lines.line1, left, s.wifiConnected ? "W+" : "W-");

  switch (s.phState) {
    case ValueState::Value: std::snprintf(left, sizeof(left), "PH %.2f", static_cast<double>(s.phValue)); break;
    case ValueState::Invalid: std::snprintf(left, sizeof(left), "PH INVALID"); break;
    case ValueState::Stale: std::snprintf(left, sizeof(left), "PH STALE"); break;
    default: std::snprintf(left, sizeof(left), "PH --.--"); break;
  }
  if (s.queued > 0) {
    std::snprintf(right, sizeof(right), "Q%u", static_cast<unsigned>(s.queued > 999 ? 999 : s.queued));
  } else if (!s.timeSynced) {
    std::snprintf(right, sizeof(right), "NTP?");
  } else {
    right[0] = '\0';
  }
  compose(lines.line2, left, right);
  return lines;
}

}  // namespace aq
