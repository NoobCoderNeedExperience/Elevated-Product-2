#include "aq_types.h"

namespace aq {
const char* statusName(SensorStatus s) {
  switch (s) {
    case SensorStatus::Ok: return "ok";
    case SensorStatus::Error: return "error";
    default: return "missing";
  }
}
}  // namespace aq
