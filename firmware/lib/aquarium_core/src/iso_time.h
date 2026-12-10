// UTC time formatting without libc time zone support (SYS-NFR-08).
#pragma once
#include <cstddef>
#include <cstdint>

namespace aq {

struct CivilDate {
  int year, month, day, hour, minute, second;
};

CivilDate civilFromEpoch(int64_t epochS);
// "2026-12-03T07:00:00Z". out must hold at least 21 bytes.
void formatIsoUtc(int64_t epochS, char* out, size_t outLen);

// Treat the clock as synchronised only after this date (1 Dec 2026 00:00 UTC),
// so the ESP32's default 1970 clock is never sent as measured_at.
constexpr int64_t kMinValidEpochS = 1796083200;

}  // namespace aq
