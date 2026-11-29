/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /api/agent/search?q=…&channel=Public&limit=5 — Agentforce action "Search Knowledge (Service Next)".
 */
import { checkAgentKey, parseChannels, searchKnowledge } from '@/lib/agent/knowledge.server';
import type { Route } from './+types/api.agent.search';

export async function loader({ request }: Route.LoaderArgs) {
  const denied = checkAgentKey(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 300);
  if (!q) return Response.json({ error: 'q is required' }, { status: 400 });
  const limit = Math.min(10, Math.max(1, Number(url.searchParams.get('limit')) || 5));
  try {
    const body = await searchKnowledge(q, { channels: parseChannels(url.searchParams.get('channel')), limit, withContent: Math.min(3, limit) });
    return Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('[agent search]', e);
    return Response.json({ error: 'Search failed' }, { status: 502 });
  }
}
