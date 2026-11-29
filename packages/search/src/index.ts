/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { ProviderInfo } from './types';

export * from './providers/contentful';
export * from './types';

/**
 * The provider catalog shown by the installer and `create-site`. Only Contentful ships today; the rest are listed so
 * teams can see what's planned. Adding one = implement `SearchProvider` and register it in the site's search config.
 * (Data360 is intentionally not offered as a vector store.)
 */
export const SEARCH_PROVIDERS: ProviderInfo[] = [
  {
    id: 'contentful',
    label: 'Contentful',
    status: 'available',
    description: 'Keyword search on the Contentful GraphQL API. No extra services, works out of the box.',
  },
  {
    id: 'algolia',
    label: 'Algolia',
    status: 'coming-soon',
    description: 'Hosted keyword + NeuralSearch index kept in sync by a Contentful webhook.',
  },
  {
    id: 'vector',
    label: 'Vector (pgvector / hosted)',
    status: 'coming-soon',
    description: 'Semantic search on your own embeddings index for meaning-based matching and Agentforce grounding.',
  },
];
