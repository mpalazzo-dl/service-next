/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { data } from 'react-router';
import { ArticleList } from '@/components/knowledge/article-card';
import { Crumbs, StillNeedHelp } from '@/components/knowledge/article-parts';
import { Pagination } from '@/components/knowledge/pagination';
import { Link } from '@/components/link';
import { getConfig } from '@/lib/config.server';
import { listArticles } from '@/lib/contentful/articles.server';
import { safely } from '@/lib/contentful/graphql.server';
import { findConceptBySlug, getTaxonomy } from '@/lib/contentful/taxonomy.server';
import { toListItem } from '@/lib/knowledge.server';
import { previewHeaders } from '@/lib/preview.server';
import { requestContext } from '@/lib/request.server';
import { topicPath } from '@/lib/urls';
import { cn, getAll } from '@/lib/utils';
import type { Route } from './+types/_app.topics.$slug';

export async function loader({ request, params }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  const { knowledge } = getConfig();
  const url = new URL(request.url);
  const taxonomy = await getTaxonomy(ctx.locale, ctx.preview);
  const concept = findConceptBySlug(taxonomy, params.slug);
  if (!concept) throw data('Topic not found', { status: 404 });
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const types = getAll(url.searchParams, 'type').filter((t) => knowledge.recordTypes.includes(t));
  // Matches articles tagged with this topic or any sub-topic (Contentful `descendants` filter).
  const result = await safely(() => listArticles({ ...ctx, concepts: [concept.id], recordTypes: types, page, pageSize: knowledge.pageSize }));
  if (result === undefined) throw data('Content is temporarily unavailable.', { status: 503 });
  const parents = concept.broader.map((id) => taxonomy.byId[id]).filter(Boolean);
  return data(
    {
      topic: { label: concept.label, definition: concept.definition, slug: concept.slug },
      parents: parents.map((p) => ({ label: p.label, href: topicPath(p.slug) })),
      children: (taxonomy.childrenOf[concept.id] ?? []).map((id) => taxonomy.byId[id]).filter(Boolean).map((c) => ({ label: c.label, href: topicPath(c.slug) })),
      articles: result.items.map((a) => toListItem(a, taxonomy)),
      total: result.total,
      page,
      pageCount: Math.max(1, Math.ceil(result.total / knowledge.pageSize)),
      recordTypes: knowledge.recordTypes,
      selectedTypes: types,
    },
    { headers: ctx.preview ? previewHeaders : undefined },
  );
}

export const meta: Route.MetaFunction = ({ data }) => [
  { title: data ? `${data.topic.label} · Help center` : 'Topic' },
  ...(data?.topic.definition ? [{ name: 'description', content: data.topic.definition }] : []),
];

export default function Topic({ loaderData: d }: Route.ComponentProps) {
  const typeHref = (t: string | null) => (t ? `?type=${encodeURIComponent(t)}` : '?');
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10">
      <Crumbs items={[{ label: 'Help center', href: '/' }, ...d.parents, { label: d.topic.label }]} />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{d.topic.label}</h1>
        {d.topic.definition && <p className="text-muted-foreground">{d.topic.definition}</p>}
      </header>
      {!!d.children.length && (
        <ul className="flex flex-wrap gap-2">
          {d.children.map((c) => (
            <li key={c.href}>
              <Link to={c.href} className="bg-secondary hover:bg-accent rounded-full px-3 py-1 text-sm font-medium">
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Article type" className="flex flex-wrap gap-2 border-b pb-4">
        {[null, ...d.recordTypes].map((t) => {
          const active = t ? d.selectedTypes.includes(t) : !d.selectedTypes.length;
          return (
            <Link
              key={t ?? 'all'}
              to={typeHref(t)}
              preventScrollReset
              className={cn('rounded-md px-3 py-1.5 text-sm', active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')}
            >
              {t ?? 'All'}
            </Link>
          );
        })}
      </nav>
      <ArticleList articles={d.articles} empty="No articles in this topic yet." />
      <Pagination page={d.page} pageCount={d.pageCount} />
      <StillNeedHelp />
    </div>
  );
}
