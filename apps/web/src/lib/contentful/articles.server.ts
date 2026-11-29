/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Channel gating happens in the `where` clause (`channels_contains_some`), never at render: filtering in a component
 * would still ship restricted content in the response.
 */
import { gql } from './gql';
import { cfQuery } from './graphql.server';
import type { ArticleCard, ArticleDetail } from './types';

export type ContentArgs = { locale: string; preview: boolean; channels: string[] };

/** Preview shows every channel so editors can check restricted articles. */
const channelsFor = (a: ContentArgs) => (a.preview ? ['Public', 'Customer', 'Partner', 'Internal'] : a.channels);

const LIST = gql(/* GraphQL */ `
  query Articles($where: ArticleFilter, $preview: Boolean!, $locale: String!, $limit: Int!, $skip: Int!, $order: [ArticleOrder]) {
    articleCollection(where: $where, limit: $limit, skip: $skip, order: $order, preview: $preview, locale: $locale) {
      total
      items { ...ArticleCard }
    }
  }
`);

export type ListArgs = ContentArgs & {
  /** Concept ids; matches the concept and its descendants (server-side). */
  concepts?: string[];
  recordTypes?: string[];
  page?: number;
  pageSize?: number;
  order?: string[];
  rootOnly?: boolean;
};

export async function listArticles(a: ListArgs): Promise<{ items: ArticleCard[]; total: number }> {
  const pageSize = a.pageSize ?? 15;
  const where: Record<string, unknown> = {
    channels_contains_some: channelsFor(a),
    ...(a.recordTypes?.length && { recordType_in: a.recordTypes }),
    ...(a.concepts?.length && { contentfulMetadata: { concepts: { descendants: { id_contains_some: a.concepts } } } }),
    ...(a.rootOnly && { parentArticle_exists: false }),
  };
  const data = await cfQuery<{ articleCollection: { total: number; items: (ArticleCard | null)[] } }>(
    LIST,
    {
      where,
      locale: a.locale,
      limit: pageSize,
      skip: Math.max(0, ((a.page ?? 1) - 1) * pageSize),
      order: a.order ?? ['title_ASC'],
    },
    { preview: a.preview },
  );
  return { items: data.articleCollection.items.filter((x): x is ArticleCard => !!x), total: data.articleCollection.total };
}

const DETAIL = gql(/* GraphQL */ `
  query Article($slug: String!, $channels: [String]!, $preview: Boolean!, $locale: String!) {
    articleCollection(where: { slug: $slug, channels_contains_some: $channels }, limit: 1, preview: $preview, locale: $locale) {
      items {
        ...ArticleCard
        keywords
        nextReviewDate
        bodyCopy { json }
        seo { ...Metadata }
        relatedArticlesCollection(limit: 4) { items { ...ArticleCard } }
        attachmentsCollection(limit: 10) { items { __typename sys { id } internalTitle slug pdf { ...Asset } } }
      }
    }
  }
`);

/** One article by its (leaf) slug, or null if missing or outside the caller's channels. */
export async function getArticle(slug: string, a: ContentArgs): Promise<ArticleDetail | null> {
  const data = await cfQuery<{ articleCollection: { items: (ArticleDetail | null)[] } }>(
    DETAIL,
    { slug, channels: channelsFor(a), locale: a.locale },
    { preview: a.preview },
  );
  return data.articleCollection.items[0] ?? null;
}

const CHILDREN = gql(/* GraphQL */ `
  query ChildArticles($parentId: String!, $channels: [String]!, $preview: Boolean!, $locale: String!) {
    articleCollection(
      where: { parentArticle: { sys: { id: $parentId } }, channels_contains_some: $channels }
      limit: 50
      order: [title_ASC]
      preview: $preview
      locale: $locale
    ) { items { ...ArticleCard } }
  }
`);

/** Children by `parentArticle` (not linkedFrom, which would also return articles that merely relate to this one). */
export async function getChildArticles(parentId: string, a: ContentArgs): Promise<ArticleCard[]> {
  const data = await cfQuery<{ articleCollection: { items: (ArticleCard | null)[] } }>(
    CHILDREN,
    { parentId, channels: channelsFor(a), locale: a.locale },
    { preview: a.preview },
  );
  return data.articleCollection.items.filter((x): x is ArticleCard => !!x);
}

const PATHS = /* GraphQL */ `
  query ArticlePaths($channels: [String]!, $preview: Boolean!, $locale: String!, $skip: Int!) {
    articleCollection(where: { channels_contains_some: $channels }, limit: 500, skip: $skip, preview: $preview, locale: $locale) {
      total
      items { slug sys { publishedAt } parentArticle { slug parentArticle { slug parentArticle { slug } } } }
    }
  }
`;

/** Every article path (sitemap). */
export async function listArticlePaths(a: ContentArgs) {
  const out: { slug: string; sys: { publishedAt?: string }; parentArticle: ArticleCard['parentArticle'] }[] = [];
  for (let skip = 0; ; skip += 500) {
    const data = await cfQuery<{ articleCollection: { total: number; items: typeof out } }>(
      PATHS,
      { channels: channelsFor(a), locale: a.locale, skip },
      { preview: a.preview },
    );
    out.push(...data.articleCollection.items.filter(Boolean));
    if (out.length >= data.articleCollection.total) return out;
  }
}

const BY_ID = gql(/* GraphQL */ `
  query ArticleById($id: String!, $channels: [String]!, $preview: Boolean!, $locale: String!) {
    articleCollection(where: { sys: { id: $id }, channels_contains_some: $channels }, limit: 1, preview: $preview, locale: $locale) {
      items { ...ArticleCard keywords bodyCopy { json } }
    }
  }
`);

/** Card fields + raw rich text (no links) by entry id. Used by the Agentforce article endpoint. */
export async function getArticleById(id: string, a: ContentArgs) {
  const data = await cfQuery<{
    articleCollection: { items: ((ArticleCard & { keywords: string[] | null; bodyCopy: { json: unknown } | null }) | null)[] };
  }>(BY_ID, { id, channels: channelsFor(a), locale: a.locale }, { preview: a.preview });
  return data.articleCollection.items[0] ?? null;
}

/** Several articles by entry id, channel-gated, in the given order (case deflection: articles viewed). */
export async function getArticlesByIds(ids: string[], a: ContentArgs): Promise<ArticleCard[]> {
  if (!ids.length) return [];
  const data = await cfQuery<{ articleCollection: { items: (ArticleCard | null)[] } }>(
    LIST,
    { where: { sys: { id_in: ids }, channels_contains_some: channelsFor(a) }, locale: a.locale, limit: ids.length, skip: 0, order: ['title_ASC'] },
    { preview: a.preview },
  );
  const byId = new Map(data.articleCollection.items.filter((x): x is ArticleCard => !!x).map((x) => [x.sys.id, x]));
  return ids.map((id) => byId.get(id)).filter((x): x is ArticleCard => !!x);
}
