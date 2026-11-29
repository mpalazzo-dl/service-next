/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { SearchHit, SearchProvider, SearchQuery, SearchResult } from '../types';

/** Runs a Contentful GraphQL query (the site injects its server-only client so tokens never leave the server). */
export type GraphQLExecutor = <T>(query: string, variables: Record<string, unknown>, opts: { preview: boolean }) => Promise<T>;

export type ContentfulProviderOptions = {
  graphql: GraphQLExecutor;
  /** Expand a concept id to itself plus its descendants, for in-memory topic filtering after facet counting. */
  descendantsOf?: (conceptId: string) => string[];
  /** Candidate pool fetched from Contentful before ranking. */
  candidates?: number;
};

const STOP_WORDS = new Set(
  'a an and are as at be but by can do does for from how i if in into is it its me my no not of on or our so that the their then there these this to was we what when where which who why will with you your'.split(
    ' ',
  ),
);

/** Lowercase content words, longest first (more specific terms matter more), max 6. */
export function terms(q: string): string[] {
  const words = q
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
  return [...new Set(words)].sort((a, b) => b.length - a.length).slice(0, 6);
}

type Card = {
  sys: { id: string };
  title: string;
  slug: string;
  summary: string | null;
  keywords: string[] | null;
  recordType: string;
  channels: string[] | null;
  articleNumber: string | null;
  publishDate: string | null;
  parentArticle: { slug: string; parentArticle: { slug: string; parentArticle: { slug: string } | null } | null } | null;
  contentfulMetadata: { concepts: { id: string }[] };
};

const QUERY = /* GraphQL */ `
  query ServiceNextSearch($where: ArticleFilter!, $preview: Boolean!, $locale: String!, $limit: Int!) {
    articleCollection(where: $where, limit: $limit, preview: $preview, locale: $locale) {
      total
      items {
        sys { id }
        title
        slug
        summary
        keywords
        recordType
        channels
        articleNumber
        publishDate
        parentArticle { slug parentArticle { slug parentArticle { slug } } }
        contentfulMetadata { concepts { id } }
      }
    }
  }
`;

const parentSlugs = (a: Card) => {
  const out: string[] = [];
  for (let p = a.parentArticle as { slug: string; parentArticle?: unknown } | null; p; p = p.parentArticle as typeof p)
    out.unshift(p.slug);
  return out;
};

/** Score one article for a query. Exported for tests and for providers that rerank. */
export function score(a: Pick<Card, 'title' | 'summary' | 'keywords'>, q: string, ts: string[]) {
  const title = a.title.toLowerCase();
  const summary = (a.summary ?? '').toLowerCase();
  const keywords = (a.keywords ?? []).map((k) => k.toLowerCase());
  const matchedIn = new Set<SearchHit['matchedIn'][number]>();
  let s = 0;
  const phrase = q.trim().toLowerCase();
  if (phrase.length > 3 && title.includes(phrase)) s += 8;
  for (const t of ts) {
    const re = new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    if (re.test(title)) (s += 5), matchedIn.add('title');
    if (re.test(summary)) (s += 2), matchedIn.add('summary');
    if (keywords.some((k) => k === t || k.startsWith(t))) (s += 3), matchedIn.add('keywords');
  }
  // Contentful matched it, so if nothing above did the match is in the body.
  if (!matchedIn.size) (s += 1), matchedIn.add('body');
  // Reward covering more of the query.
  const covered = ts.filter((t) => title.includes(t) || summary.includes(t) || keywords.some((k) => k.includes(t)));
  s += ts.length ? (covered.length / ts.length) * 3 : 0;
  return { score: s, matchedIn: [...matchedIn] };
}

/**
 * Keyword search on the Contentful GraphQL API. Zero extra infrastructure: it is the default so a fresh install has
 * working search. Ranking is lexical (title > keywords > summary > body), so it can't match by meaning — that's what
 * the "coming soon" semantic providers are for.
 */
export function contentfulSearchProvider(opts: ContentfulProviderOptions): SearchProvider {
  const candidates = opts.candidates ?? 100;
  return {
    id: 'contentful',
    label: 'Contentful',
    capabilities: { semantic: false, facets: true, externalIndex: false },
    async search(query: SearchQuery): Promise<SearchResult> {
      const ts = terms(query.q);
      if (!ts.length) return { hits: [], facets: {}, total: 0, provider: 'contentful' };
      const where: Record<string, unknown> = {
        channels_contains_some: query.channels,
        OR: [
          ...ts.flatMap((t) => [{ title_contains: t }, { summary_contains: t }, { bodyCopy_contains: t }]),
          { keywords_contains_some: ts },
        ],
        ...(query.recordTypes?.length && { recordType_in: query.recordTypes }),
      };
      const data = await opts.graphql<{ articleCollection: { items: Card[] } }>(
        QUERY,
        { where, preview: !!query.preview, locale: query.locale, limit: candidates },
        { preview: !!query.preview },
      );
      const items = data.articleCollection.items.filter(Boolean);
      // Facets before the topic filter so the filter UI can show counts for every topic.
      const facets: Record<string, number> = {};
      for (const a of items) for (const c of a.contentfulMetadata.concepts) facets[c.id] = (facets[c.id] ?? 0) + 1;
      const wanted = query.concepts?.length
        ? new Set(query.concepts.flatMap((c) => opts.descendantsOf?.(c) ?? [c]))
        : undefined;
      const hits = items
        .filter((a) => !wanted || a.contentfulMetadata.concepts.some((c) => wanted.has(c.id)))
        .map((a): SearchHit => {
          const s = score(a, query.q, ts);
          return {
            id: a.sys.id,
            slug: a.slug,
            parentSlugs: parentSlugs(a),
            title: a.title,
            summary: a.summary ?? '',
            recordType: a.recordType,
            channels: a.channels ?? [],
            articleNumber: a.articleNumber,
            concepts: a.contentfulMetadata.concepts.map((c) => c.id),
            publishDate: a.publishDate,
            ...s,
          };
        })
        .sort((x, y) => y.score - x.score || (y.publishDate ?? '').localeCompare(x.publishDate ?? ''));
      const limited = hits.slice(0, query.limit ?? 20);
      return { hits: limited, facets, total: hits.length, provider: 'contentful' };
    },
  };
}
