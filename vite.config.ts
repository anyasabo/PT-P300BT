import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

// Chrome keeps the font and serial permissions per origin, so 8000 is the usual port.
// Set PORT in a second checkout: its tests must not use the server of the first one.
const port = Number(process.env.PORT ?? 8000);

export default defineConfig({
  root: 'web',
  // GitHub Pages serves the site from a project sub-path.
  base: './',
  plugins: [svelte()],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
    testTimeout: 30_000,
  },
});
