// Serial command line used for pH calibration and fault injection.
//
//   help                      list commands
//   status                    current samples, queue, calibration
//   cal show                  calibration in use and recorded points
//   cal point 6.86            record the probe voltage in a buffer (4.01, 6.86, 9.18)
//   cal save                  fit the recorded points, store with a new calibration_id
//   cal clear                 forget recorded points
//   cal default               go back to the built-in (uncalibrated) line
//   inject temp|ph <v>        use a fixed value (DEV-FR-07 test: inject temp -1)
//   inject temp|ph error      force an error sample
//   inject temp|ph stale      stop producing samples (DEV-FR-15 test)
//   inject temp|ph off        back to the real sensor
//   log samples on|off        print every 1 Hz sample (DEV-FR-01 test)
//   reboot                    restart the ESP32
#pragma once
#include <cstddef>

#include "device_app.h"

namespace aq {

enum class CliAction : unsigned char { None, Reboot, SamplesLogOn, SamplesLogOff };

// Executes one line and writes a human-readable answer into out.
CliAction handleCommand(const char* line, DeviceApp& app, size_t queued, char* out, size_t outLen);

}  // namespace aq
