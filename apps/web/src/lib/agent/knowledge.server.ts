/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Agentforce grounding. Agentforce (or any MCP client) calls these through a Named Credential that sends the
 * shared key; retrieval goes through the site's configured search provider, so grounding uses the same index and
 * channel rules as the help center. No Data360 vector store is involved.
 */
import { timingSafeEqual } from 'node:crypto';
import { getConfig } from '../config.server';
import { getArticleById } from '../contentful/articles.server';
import { conceptLabels, getTaxonomy } from '../contentful/taxonomy.server';
import type { ArticlePathNode } from '../contentful/types';
import { env } from '../env.server';
import { search } from '../search.server';
import { articlePathFromSlugs } from '../urls';
import { excerpt, richTextToMarkdown } from './markdown';

const ALL_CHANNELS = ['Public', 'Customer', 'Partner', 'Internal'];

/** 503 when no key is configured (endpoint off), 401 on a wrong key. */
export function checkAgentKey(request: Request): Response | null {
  const expected = env.agentApiKey;
  if (!expected) return Response.json({ error: 'Agent API is not configured (set SERVICE_NEXT_AGENT_API_KEY).' }, { status: 503 });
  const auth = request.headers.get('authorization');
  const got = request.headers.get('x-service-next-key') ?? (auth?.startsWith('Bearer ') ? auth.slice(7) : '');
  const ok = got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  return ok ? null : Response.json({ error: 'Unauthorized' }, { status: 401 });
}

/**
 * Channel the agent answers for. Agent-facing (employee) agents may pass Internal; a customer-facing Service Agent
 * should pass Public, or Customer/Partner for an authenticated messaging session.
 */
export function parseChannels(value: string | null): string[] {
  const asked = (value ?? 'Public')
    .split(/[,;]/)
    .map((c) => c.trim())
    .map((c) => ALL_CHANNELS.find((x) => x.toLowerCase() === c.toLowerCase()))
    .filter((c): c is string => !!c);
  return asked.length ? [...new Set(asked)] : ['Public'];
}

export type GroundingArticle = {
  id: string;
  articleNumber: string | null;
  title: string;
  url: string;
  recordType: string;
  summary: string;
  topics: string[];
  channels: string[];
  updatedAt: string | null;
  content: string;
};

export async function searchKnowledge(q: string, opts: { channels: string[]; limit: number; withContent: number }) {
  const { site } = getConfig();
  const locale = site.defaultLocale;
  const [result, taxonomy] = await Promise.all([search({ q, channels: opts.channels, locale, limit: opts.limit }), getTaxonomy(locale)]);
  const base = env.site.url.replace(/\/$/, '');
  // Bodies for the top hits so the agent can answer without a second call; the rest are cited by summary.
  const bodies = await Promise.all(
    result.hits.slice(0, opts.withContent).map((h) => getArticleById(h.id, { locale, preview: false, channels: opts.channels })),
  );
  return {
    query: q,
    provider: result.provider,
    total: result.total,
    results: result.hits.map((h, i) => ({
      id: h.id,
      articleNumber: h.articleNumber ?? null,
      title: h.title,
      url: `${base}${articlePathFromSlugs(h.parentSlugs, h.slug)}`,
      recordType: h.recordType,
      summary: h.summary,
      score: Math.round(h.score * 100) / 100,
      topics: conceptLabels(taxonomy, h.concepts.map((id) => ({ id }))).map((c) => c.label),
      content: bodies[i]?.bodyCopy ? excerpt(richTextToMarkdown(bodies[i]!.bodyCopy!.json), 2000) : '',
    })),
  };
}

export async function getKnowledgeArticle(id: string, channels: string[]): Promise<GroundingArticle | null> {
  const { site } = getConfig();
  const locale = site.defaultLocale;
  const [a, taxonomy] = await Promise.all([getArticleById(id, { locale, preview: false, channels }), getTaxonomy(locale)]);
  if (!a) return null;
  const parents: string[] = [];
  for (let p: ArticlePathNode | null | undefined = a.parentArticle; p; p = p.parentArticle) parents.unshift(p.slug);
  return {
    id: a.sys.id,
    articleNumber: a.articleNumber,
    title: a.title,
    url: `${env.site.url.replace(/\/$/, '')}${articlePathFromSlugs(parents, a.slug)}`,
    recordType: a.recordType,
    summary: a.summary ?? '',
    topics: conceptLabels(taxonomy, a.contentfulMetadata.concepts).map((c) => c.label),
    channels: a.channels ?? [],
    updatedAt: a.sys.publishedAt ?? a.publishDate,
    content: richTextToMarkdown(a.bodyCopy?.json),
  };
}
