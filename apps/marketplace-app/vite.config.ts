/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Contentful-hosted apps are served from a sub-path, so assets must be relative.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', sourcemap: false },
  server: { port: 1234 },
});
