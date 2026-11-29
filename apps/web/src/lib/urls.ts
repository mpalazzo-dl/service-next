/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { AnyLink, ArticlePathNode, LinkTargetEntry } from './contentful/types';

/** Nested article URL: /articles/{root}/{parent}/{child}. */
export function articlePath(a: ArticlePathNode): string {
  const slugs: string[] = [];
  for (let n: ArticlePathNode | null | undefined = a; n; n = n.parentArticle) slugs.unshift(n.slug);
  return `/articles/${slugs.join('/')}`;
}
export const articlePathFromSlugs = (parents: string[], slug: string) => `/articles/${[...parents, slug].join('/')}`;

export const topicPath = (slug: string) => `/topics/${slug}`;

export function entryHref(target: LinkTargetEntry | null | undefined): string | null {
  if (!target) return null;
  switch (target.__typename) {
    case 'Article':
      return articlePath(target);
    case 'Page':
      return `/${target.slug}`;
    case 'PdfDocument':
      return `/resource/pdf/${target.slug}`;
    default:
      return null;
  }
}

/**
 * Resolve a 🌐 Link / 🌐 External Link. The external-link icon is derived here from the TYPE the reference resolves
 * to (Service Next convention: never an authored flag). A relative External Link URL (e.g. "/support/contact") is
 * a code route and is treated as internal.
 */
export function resolveLink(link: AnyLink | null | undefined): { href: string; external: boolean; newTab: boolean } | null {
  if (!link) return null;
  if (link.__typename === 'ExternalLink') {
    if (!link.url) return null;
    const external = /^(https?:)?\/\//.test(link.url) || link.url.startsWith('mailto:') || link.url.startsWith('tel:');
    return { href: link.url, external, newTab: link.target === '_blank' };
  }
  const href = entryHref(link.link);
  return href ? { href, external: false, newTab: link.target === '_blank' } : null;
}
