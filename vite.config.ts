import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Rollup pulls the static dependencies of a manual chunk into that chunk unless they are assigned
 * elsewhere. `preaimTypes.ts` is the only runtime dependency of the map packs, so it needs its own
 * chunk; otherwise the entry would have to download a whole map pack to reach it.
 */
function manualChunks(id: string): string | undefined {
  if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(id)) return 'react-vendor';
  if (/\/node_modules\/three\//.test(id)) return 'three-vendor';
  if (/\/node_modules\/lucide-react\//.test(id)) return 'icons-vendor';
  if (/\/src\/core\/preaimTypes\.ts/.test(id)) return 'preaim-core';
  const pack = /\/src\/core\/preaimPack([1-5])\.ts/.exec(id);
  return pack ? `preaim-pack-${pack[1]}` : undefined;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  test: {
    testTimeout: 30_000,
    setupFiles: ['src/core/__tests__/vitestSetup.ts'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
});
