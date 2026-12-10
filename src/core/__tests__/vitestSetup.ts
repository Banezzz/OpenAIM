import { afterEach } from 'vitest';

const schedulePostIoYield: (cb: () => void) => void =
  (globalThis as unknown as { setImmediate?: (cb: () => void) => void }).setImmediate ??
  ((cb) => setTimeout(cb, 0));

// Yield through libuv's poll -> check phase after every test so worker-to-parent
// birpc `onTaskUpdate` ACKs are always drained promptly on 2-vCPU CI runners,
// even inside files with 100+ back-to-back synchronous geometry tests.
afterEach(
  () =>
    new Promise<void>((resolve) => {
      schedulePostIoYield(resolve);
    }),
);
