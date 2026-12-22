import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // Las suites de API comparten PostgreSQL de prueba; correrlas en serie
    // evita carreras en migraciones y contadores.
    fileParallelism: false,
  },
});
