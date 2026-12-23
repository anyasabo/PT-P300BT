import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Chrome keeps the font and serial permissions per origin, so 8000 is the usual port.
// Set PORT in a second checkout: its tests must not use the server of the first one.
const port = Number(process.env.PORT ?? 8000);

// GitHub Pages cannot send headers, so the policy is in the page. The development
// server needs inline scripts, so only the build has it.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' blob:", // The images of the user, and text with a font feature.
  "font-src 'self' data:", // A loaded font in the picture of that text.
  "style-src 'self' 'unsafe-inline'", // The style attributes of that picture and of the zoom.
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const securityPolicy: Plugin = {
  name: 'security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  root: 'web',
  // GitHub Pages serves the site from a project sub-path.
  base: './',
  plugins: [svelte(), securityPolicy],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
    testTimeout: 30_000,
  },
});
