// Minimal Unity-compatible shim so the native tests can be built with plain
// g++ (firmware/Makefile) where PlatformIO is not available. `pio test -e
// native` uses the real Unity framework instead; this file is not on its path.
#pragma once
#include <cmath>
#include <cstdio>
#include <cstring>

namespace unity_shim {
inline int& failures() { static int f = 0; return f; }
inline int& tests() { static int t = 0; return t; }
inline bool& currentFailed() { static bool c = false; return c; }
inline void fail(const char* file, int line, const char* msg) {
  if (!currentFailed()) ++failures();
  currentFailed() = true;
  std::printf("  FAIL %s:%d: %s\n", file, line, msg);
}
}  // namespace unity_shim

void setUp(void);
void tearDown(void);

#define UNITY_BEGIN() (unity_shim::failures() = 0, unity_shim::tests() = 0, 0)
#define UNITY_END() \
  (std::printf("%d Tests %d Failures\n", unity_shim::tests(), unity_shim::failures()), unity_shim::failures())
#define RUN_TEST(fn)                                                             \
  do {                                                                           \
    unity_shim::currentFailed() = false;                                         \
    ++unity_shim::tests();                                                       \
    setUp();                                                                     \
    fn();                                                                        \
    tearDown();                                                                  \
    std::printf("%s %s\n", unity_shim::currentFailed() ? "[FAIL]" : "[ OK ]", #fn); \
  } while (0)

#define UNITY_SHIM_CHECK(cond, msg)                                    \
  do {                                                                 \
    if (!(cond)) {                                                     \
      unity_shim::fail(__FILE__, __LINE__, msg);                       \
      return;                                                          \
    }                                                                  \
  } while (0)

#define TEST_ASSERT_TRUE(c) UNITY_SHIM_CHECK((c), "expected true: " #c)
#define TEST_ASSERT_FALSE(c) UNITY_SHIM_CHECK(!(c), "expected false: " #c)
#define TEST_ASSERT_TRUE_MESSAGE(c, m) UNITY_SHIM_CHECK((c), m)
#define TEST_ASSERT_EQUAL(e, a) UNITY_SHIM_CHECK((e) == (a), "expected " #e " == " #a)
#define TEST_ASSERT_EQUAL_INT(e, a) TEST_ASSERT_EQUAL(e, a)
#define TEST_ASSERT_EQUAL_UINT32(e, a) TEST_ASSERT_EQUAL(e, a)
#define TEST_ASSERT_EQUAL_size_t(e, a) TEST_ASSERT_EQUAL(e, a)
#define TEST_ASSERT_NULL(p) UNITY_SHIM_CHECK((p) == nullptr, "expected null: " #p)
#define TEST_ASSERT_NOT_NULL(p) UNITY_SHIM_CHECK((p) != nullptr, "expected not null: " #p)
#define TEST_ASSERT_EQUAL_STRING(e, a)                                                       \
  do {                                                                                       \
    const char* e_ = (e);                                                                    \
    const char* a_ = (a);                                                                    \
    if (!(e_ && a_ && std::strcmp(e_, a_) == 0)) {                                           \
      char m_[512];                                                                          \
      std::snprintf(m_, sizeof(m_), "expected \"%s\" got \"%s\"", e_ ? e_ : "(null)", a_ ? a_ : "(null)"); \
      unity_shim::fail(__FILE__, __LINE__, m_);                                              \
      return;                                                                                \
    }                                                                                        \
  } while (0)
#define TEST_ASSERT_FLOAT_WITHIN(d, e, a)                                                     \
  do {                                                                                        \
    double d_ = (d), e_ = (e), a_ = (a);                                                      \
    if (!(std::fabs(e_ - a_) <= d_)) {                                                        \
      char m_[160];                                                                           \
      std::snprintf(m_, sizeof(m_), "expected %f +/- %f got %f", e_, d_, a_);                 \
      unity_shim::fail(__FILE__, __LINE__, m_);                                               \
      return;                                                                                 \
    }                                                                                         \
  } while (0)
