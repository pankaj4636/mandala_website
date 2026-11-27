import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Plain Vitest config (not getViteConfig) so unit tests run in Node without the Cloudflare dev runtime.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts'],
      // build-time data access is exercised by the build itself, not unit tests
      exclude: ['src/lib/**/*.d.ts', 'src/lib/catalogue.ts'],
      reporter: ['text', 'html'],
      // NFR-MT-02: ≥ 80% coverage of pricing, shipping, reservation and webhook logic
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
