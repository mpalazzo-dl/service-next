/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A search provider finds Knowledge articles. The site's /search page, the assistant, case deflection and the
 * Agentforce grounding endpoints all go through the one configured provider, so swapping providers (Contentful →
 * Algolia, …) changes retrieval everywhere at once.
 *
 * Providers MUST enforce `channels` server-side: an article outside the caller's channels must never be returned.
 */
export interface SearchProvider {
  readonly id: string;
  readonly label: string;
  readonly capabilities: SearchCapabilities;
  search(query: SearchQuery): Promise<SearchResult>;
  /** Called by the revalidate webhook for providers that keep their own index. */
  index?(articleIds: string[]): Promise<void>;
  remove?(articleIds: string[]): Promise<void>;
}

export type SearchCapabilities = {
  /** Meaning-based matching (embeddings) rather than keywords only. */
  semantic: boolean;
  /** Counts per topic concept in results. */
  facets: boolean;
  /** Requires an external index kept in sync by webhooks. */
  externalIndex: boolean;
};

export type SearchQuery = {
  q: string;
  /** Channels the caller may see, e.g. ["Public"] anonymously, ["Public","Customer"] when signed in. */
  channels: string[];
  /** Taxonomy concept ids; matches articles tagged with the concept or any descendant. */
  concepts?: string[];
  recordTypes?: string[];
  locale: string;
  limit?: number;
  preview?: boolean;
};

export type SearchHit = {
  id: string;
  slug: string;
  /** Parent slugs, root first, for building the nested article URL. */
  parentSlugs: string[];
  title: string;
  summary: string;
  recordType: string;
  channels: string[];
  articleNumber?: string | null;
  concepts: string[];
  publishDate?: string | null;
  score: number;
  /** Where the match was found; useful for highlighting. */
  matchedIn: ('title' | 'summary' | 'keywords' | 'body')[];
};

export type SearchResult = {
  hits: SearchHit[];
  /** Concept id → number of hits tagged with it (before the concept filter is applied). */
  facets: Record<string, number>;
  total: number;
  provider: string;
};

export type ProviderInfo = {
  id: string;
  label: string;
  status: 'available' | 'coming-soon';
  description: string;
};
