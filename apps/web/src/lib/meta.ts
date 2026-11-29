/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { MetaDescriptor } from 'react-router';
import type { CfMetadata } from './contentful/types';

/** 🌐 Metadata entry → <meta> tags, with page-level fallbacks. */
export function buildMeta(seo: CfMetadata | null | undefined, fallback: { title: string; description?: string }): MetaDescriptor[] {
  const title = seo?.title || fallback.title;
  const description = seo?.description || fallback.description;
  const robots = [seo?.searchIndex ?? 'index', seo?.searchEngineVisibility ?? 'follow'].join(', ');
  return [
    { title },
    ...(description ? [{ name: 'description', content: description }] : []),
    { name: 'robots', content: robots },
    { property: 'og:title', content: seo?.socialTitle || title },
    ...(seo?.socialDescription || description ? [{ property: 'og:description', content: seo?.socialDescription || description }] : []),
    ...(seo?.socialImage?.url ? [{ property: 'og:image', content: `${seo.socialImage.url}?w=1200&h=630&fit=fill` }] : []),
    ...(seo?.keywords?.length ? [{ name: 'keywords', content: seo.keywords.join(', ') }] : []),
  ];
}
