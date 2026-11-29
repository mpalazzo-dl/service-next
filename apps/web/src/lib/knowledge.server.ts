/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shapes Contentful data into the small, serialisable view models the knowledge components render.
 */
import type { SearchHit } from '@service-next/search';
import type { ArticleListItem } from '@/components/knowledge/article-card';
import type { ArticleCard, ConceptNode, Taxonomy } from './contentful/types';
import { articlePath, articlePathFromSlugs, topicPath } from './urls';

const topicsOf = (t: Taxonomy, ids: { id: string }[] | string[]) =>
  ids
    .map((x) => t.byId[typeof x === 'string' ? x : x.id])
    .filter(Boolean)
    .map((c) => ({ label: c.label, slug: c.slug }));

const restricted = (channels: string[] | null | undefined) => !!channels && !channels.includes('Public');

export const toListItem = (a: ArticleCard, t: Taxonomy): ArticleListItem => ({
  id: a.sys.id,
  href: articlePath(a),
  title: a.title,
  summary: a.summary ?? '',
  recordType: a.recordType,
  publishDate: a.publishDate,
  topics: topicsOf(t, a.contentfulMetadata.concepts),
  restricted: restricted(a.channels),
});

export const hitToListItem = (h: SearchHit, t: Taxonomy): ArticleListItem => ({
  id: h.id,
  href: articlePathFromSlugs(h.parentSlugs, h.slug),
  title: h.title,
  summary: h.summary,
  recordType: h.recordType,
  publishDate: h.publishDate,
  topics: topicsOf(t, h.concepts),
  restricted: restricted(h.channels),
});

export type TopicView = { id: string; label: string; slug: string; href: string; definition?: string; children: TopicView[] };

export const toTopicView = (n: ConceptNode): TopicView => ({
  id: n.id,
  label: n.label,
  slug: n.slug,
  href: topicPath(n.slug),
  definition: n.definition,
  children: n.children.map(toTopicView),
});
