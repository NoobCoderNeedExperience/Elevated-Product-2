#include "reading_queue.h"

namespace aq {

void ReadingQueue::push(const Reading& r) {
  LockGuard g(lock_);
  if (count_ == kCapacity) {
    head_ = (head_ + 1) % kCapacity;
    --count_;
    ++dropped_;
  }
  items_[(head_ + count_) % kCapacity] = r;
  ++count_;
}

bool ReadingQueue::peekOldest(Reading& out) {
  LockGuard g(lock_);
  if (count_ == 0) return false;
  out = items_[head_];
  return true;
}

bool ReadingQueue::popIfOldest(uint32_t seq) {
  LockGuard g(lock_);
  if (count_ == 0 || items_[head_].seq != seq) return false;
  head_ = (head_ + 1) % kCapacity;
  --count_;
  return true;
}

size_t ReadingQueue::size() {
  LockGuard g(lock_);
  return count_;
}

uint32_t ReadingQueue::droppedCount() {
  LockGuard g(lock_);
  return dropped_;
}

}  // namespace aq
