/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * File-based routes (React Router flat routes), like Storefront Next:
 *   _app.*      pages inside the site layout (header/footer)
 *   action.*    mutations (POST only)
 *   resource.*  loader-only endpoints (preview, PDFs, webhooks, suggestions)
 *   api.agent.* Agentforce grounding endpoints
 */
import type { RouteConfig } from '@react-router/dev/routes';
import { flatRoutes } from '@react-router/fs-routes';

export default flatRoutes({ ignoredRouteFiles: ['**/*.test.{ts,tsx}', '**/.*'] }) satisfies RouteConfig;
