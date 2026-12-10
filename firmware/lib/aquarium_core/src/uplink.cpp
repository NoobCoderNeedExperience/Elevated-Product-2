#include "uplink.h"

namespace aq {

SendAction classifyHttpStatus(int status) {
  if (status == 200 || status == 201) return SendAction::Delivered;
  if (status == 409) return SendAction::DropConflict;
  if (status == 400 || status == 404 || status == 413 || status == 422) return SendAction::DropRejected;
  if (status == 401 || status == 403) return SendAction::RetryAuth;
  return SendAction::RetryLater;
}

uint32_t backoffMs(uint32_t failures) {
  if (failures == 0) return 0;
  uint32_t ms = 2000;
  for (uint32_t i = 1; i < failures && ms < 60000; ++i) ms *= 2;
  return ms > 60000 ? 60000 : ms;
}

Uplink::Uplink(ReadingQueue& queue, ITransport& transport, IClock& clock, const DeviceIdentity& id)
    : queue_(queue), transport_(transport), clock_(clock), id_(id), path_(readingsPath(id)) {}

bool Uplink::tick() {
  const uint64_t now = clock_.uptimeMs();
  if (now < nextAttemptAt_) return false;
  if (!transport_.connected()) return false;
  Reading r;
  if (!queue_.peekOldest(r)) return false;

  const std::string body = readingToJson(r, id_);
  const HttpResult res = transport_.postJson(path_.c_str(), body.c_str());
  stats_.lastStatus = res.status;
  if (log_) log_(body.c_str(), res.status);

  switch (classifyHttpStatus(res.status)) {
    case SendAction::Delivered:
      queue_.popIfOldest(r.seq);
      if (res.status == 200) ++stats_.duplicates;
      ++stats_.delivered;
      stats_.failures = 0;
      nextAttemptAt_ = now + 100;  // backlog drains quickly, one request at a time
      break;
    case SendAction::DropConflict:
      queue_.popIfOldest(r.seq);
      ++stats_.conflicts;
      stats_.failures = 0;
      nextAttemptAt_ = now + 100;
      break;
    case SendAction::DropRejected:
      queue_.popIfOldest(r.seq);
      ++stats_.rejected;
      stats_.failures = 0;
      nextAttemptAt_ = now + 100;
      break;
    case SendAction::RetryAuth:
      ++stats_.failures;
      nextAttemptAt_ = now + 60000;
      break;
    case SendAction::RetryLater:
      ++stats_.failures;
      nextAttemptAt_ = now + backoffMs(stats_.failures);
      break;
  }
  return true;
}

}  // namespace aq
