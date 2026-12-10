// Delivers queued readings to the backend (DEV-FR-08, 11, 12, 13). Runs in
// the network task. A reading leaves the queue only after the backend has
// answered 201 (stored) or 200 (already stored), so nothing is lost during an
// outage and every resend carries the same message_id.
#pragma once
#include <cstdint>
#include <string>

#include "hal.h"
#include "reading_builder.h"
#include "reading_queue.h"

namespace aq {

enum class SendAction : uint8_t {
  Delivered,      // 200/201: remove from queue
  DropConflict,   // 409: same message_id, different content; cannot succeed, drop
  DropRejected,   // 400/404/413/422: backend refuses the reading; drop so the queue keeps moving
  RetryAuth,      // 401/403: token or device mapping wrong; keep, retry slowly
  RetryLater,     // network error, timeout, 429, 5xx: keep, exponential backoff
};

SendAction classifyHttpStatus(int status);
// Backoff after `failures` consecutive failures: 2 s, 4 s, ... capped at 60 s.
uint32_t backoffMs(uint32_t failures);

struct UplinkStats {
  uint32_t delivered = 0;
  uint32_t duplicates = 0;  // 200 answers
  uint32_t conflicts = 0;
  uint32_t rejected = 0;
  uint32_t failures = 0;  // consecutive
  int lastStatus = 0;
};

class Uplink {
 public:
  Uplink(ReadingQueue& queue, ITransport& transport, IClock& clock, const DeviceIdentity& id);
  // Sends at most one reading per call. Returns true if a request was made.
  bool tick();
  const UplinkStats& stats() const { return stats_; }
  // Called with the JSON body and HTTP status of each attempt (for the log).
  void setLogger(void (*fn)(const char* body, int status)) { log_ = fn; }

 private:
  ReadingQueue& queue_;
  ITransport& transport_;
  IClock& clock_;
  DeviceIdentity id_;
  std::string path_;
  UplinkStats stats_;
  uint64_t nextAttemptAt_ = 0;
  void (*log_)(const char*, int) = nullptr;
};

}  // namespace aq
