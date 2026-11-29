/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  // Only PUBLIC__ variables reach the browser (Storefront Next convention). Contentful and Salesforce secrets stay
  // in *.server.ts modules.
  envPrefix: ['PUBLIC__'],
  server: { port: 3000 },
  preview: { port: 3000 },
  plugins: [tailwindcss(), reactRouter(), tsconfigPaths()],
  ssr: { noExternal: ['@contentful/live-preview'] },
});
