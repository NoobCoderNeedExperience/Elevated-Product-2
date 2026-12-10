// 16x2 LCD layout (DEV-FR-14..16). Every line is exactly 16 characters, so no
// state is ever clipped.
//
//   TEMP 26.2C    W+        TEMP INVALID  W-        TEMP STALE    W+
//   PH 7.10      Q12        PH INVALID   NTP?       PH STALE
#pragma once
#include <cstddef>

namespace aq {

enum class ValueState { Value, Invalid, Stale, Waiting };

struct DisplayState {
  ValueState tempState = ValueState::Waiting;
  float tempC = 0.0f;
  ValueState phState = ValueState::Waiting;
  float phValue = 0.0f;
  bool wifiConnected = false;
  bool timeSynced = false;
  size_t queued = 0;  // readings waiting to be sent
};

constexpr size_t kLcdCols = 16;

struct LcdLines {
  char line1[kLcdCols + 1];
  char line2[kLcdCols + 1];
};

LcdLines formatLcd(const DisplayState& s);

}  // namespace aq
