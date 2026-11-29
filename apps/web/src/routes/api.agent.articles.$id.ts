/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * GET /api/agent/articles/{id}?channel=Public — Agentforce action "Get Knowledge Article (Service Next)".
 */
import { checkAgentKey, getKnowledgeArticle, parseChannels } from '@/lib/agent/knowledge.server';
import type { Route } from './+types/api.agent.articles.$id';

export async function loader({ request, params }: Route.LoaderArgs) {
  const denied = checkAgentKey(request);
  if (denied) return denied;
  if (!/^[\w.-]{1,64}$/.test(params.id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  const article = await getKnowledgeArticle(params.id, parseChannels(new URL(request.url).searchParams.get('channel')));
  if (!article) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json(article, { headers: { 'Cache-Control': 'no-store' } });
}
