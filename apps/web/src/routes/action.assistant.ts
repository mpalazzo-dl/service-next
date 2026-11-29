/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Retrieval-only help assistant (the hack's "Sage", without the Data360 dependency): finds articles with the
 * site's search provider and answers with links. When Salesforce Enhanced Chat is configured the site shows that
 * instead, so customers get an Agentforce Service Agent grounded on the same articles (see /api/agent/*).
 */
import { data } from 'react-router';
import { getTaxonomy } from '@/lib/contentful/taxonomy.server';
import { hitToListItem } from '@/lib/knowledge.server';
import { rateLimit, tooMany } from '@/lib/rate-limit.server';
import { requestContext } from '@/lib/request.server';
import { search } from '@/lib/search.server';
import type { Route } from './+types/action.assistant';

export async function action({ request }: Route.ActionArgs) {
  if (!rateLimit(request, 'assistant', 20)) throw tooMany();
  const message = String((await request.formData()).get('message') ?? '').trim().slice(0, 500);
  if (!message) return data({ reply: 'Ask me anything about our products or your account.', articles: [] });
  const ctx = requestContext(request);
  try {
    const [r, taxonomy] = await Promise.all([
      search({ q: message, channels: ctx.channels, locale: ctx.locale, limit: 3 }),
      getTaxonomy(ctx.locale),
    ]);
    const articles = r.hits.map((h) => hitToListItem(h, taxonomy));
    return {
      reply: articles.length
        ? articles.length === 1
          ? 'This article should help:'
          : `I found ${articles.length} articles that might help:`
        : "I couldn't find an article for that. Try different words, or contact our support team and we'll help directly.",
      articles,
    };
  } catch {
    return data({ reply: "Sorry — I'm having trouble searching right now. Please try again in a moment.", articles: [] }, { status: 503 });
  }
}
