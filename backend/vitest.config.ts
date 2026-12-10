import { defineConfig } from 'vitest/config';

// Tests under test/rtdb need the Firebase emulators: `npm run test:emulator`.
const emulator = !!process.env.FIREBASE_DATABASE_EMULATOR_HOST;

export default defineConfig({
  test: {
    include: emulator ? ['test/rtdb/**/*.test.ts'] : ['test/**/*.test.ts'],
    exclude: emulator ? [] : ['test/rtdb/**', 'node_modules/**'],
    testTimeout: 30_000,
    fileParallelism: !emulator,
  },
});
