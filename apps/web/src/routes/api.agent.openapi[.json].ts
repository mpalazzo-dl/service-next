/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /api/agent/openapi.json — public (no secrets in it) so Salesforce External Services can fetch it.
 */
import { agentOpenApi } from '@/lib/agent/openapi';
import { env } from '@/lib/env.server';

export function loader() {
  return Response.json(agentOpenApi(env.site.url.replace(/\/$/, '')), { headers: { 'Cache-Control': 'public, max-age=300' } });
}
