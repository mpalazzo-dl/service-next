/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { contentfulSearchProvider, type SearchProvider, type SearchQuery } from '@service-next/search';
import { getConfig } from './config.server';
import { cfQuery } from './contentful/graphql.server';
import { descendantsOf, getTaxonomy } from './contentful/taxonomy.server';

/**
 * The configured search provider. Every retrieval path (search page, assistant, case deflection, Agentforce
 * grounding endpoints) goes through here, so changing `search.provider` changes them all.
 */
export async function getSearch(locale: string, preview = false): Promise<SearchProvider> {
  const provider = getConfig().search.provider;
  if (provider !== 'contentful') {
    console.warn(`[search] provider "${provider}" is coming soon; using contentful.`);
  }
  const taxonomy = await getTaxonomy(locale, preview);
  return contentfulSearchProvider({
    graphql: (query, variables, opts) => cfQuery(query, variables, opts),
    descendantsOf: (id) => descendantsOf(taxonomy, id),
  });
}

export async function search(q: Omit<SearchQuery, 'locale'> & { locale: string }) {
  const provider = await getSearch(q.locale, q.preview);
  return provider.search(q);
}
