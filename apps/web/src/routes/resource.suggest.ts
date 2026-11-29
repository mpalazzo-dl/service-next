/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Article suggestions while a customer types a case subject (case deflection). Same search provider as /search.
 */
import { getTaxonomy } from '@/lib/contentful/taxonomy.server';
import { hitToListItem } from '@/lib/knowledge.server';
import { rateLimit } from '@/lib/rate-limit.server';
import { requestContext } from '@/lib/request.server';
import { search } from '@/lib/search.server';
import type { Route } from './+types/resource.suggest';

export async function loader({ request }: Route.LoaderArgs) {
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 200);
  if (q.length < 3 || !rateLimit(request, 'suggest', 60)) return Response.json({ q, items: [] });
  const ctx = requestContext(request);
  try {
    const [r, taxonomy] = await Promise.all([
      search({ q, channels: ctx.channels, locale: ctx.locale, preview: ctx.preview, limit: 4 }),
      getTaxonomy(ctx.locale, ctx.preview),
    ]);
    return Response.json({ q, items: r.hits.map((h) => hitToListItem(h, taxonomy)) }, { headers: { 'Cache-Control': 'private, max-age=30' } });
  } catch {
    return Response.json({ q, items: [] });
  }
}
