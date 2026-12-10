// Ring buffer of readings that are waiting to be delivered (DEV-FR-12).
// When it is full the oldest reading is dropped and counted.
#pragma once
#include <cstddef>
#include <cstdint>

#include "aq_types.h"
#include "hal.h"

namespace aq {

class ReadingQueue {
 public:
  static constexpr size_t kCapacity = 480;  // 2 hours at one reading per 15 s

  explicit ReadingQueue(ILock& lock) : lock_(lock) {}

  void push(const Reading& r);
  // Copies the oldest reading; false if empty.
  bool peekOldest(Reading& out);
  // Removes the oldest reading only if it is still the one with this seq
  // (it may have been dropped by an overflow in between).
  bool popIfOldest(uint32_t seq);
  size_t size();
  uint32_t droppedCount();

 private:
  ILock& lock_;
  Reading items_[kCapacity];
  size_t head_ = 0;  // index of oldest
  size_t count_ = 0;
  uint32_t dropped_ = 0;
};

}  // namespace aq
