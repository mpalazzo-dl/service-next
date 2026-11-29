/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { data, type ShouldRevalidateFunctionArgs } from 'react-router';
import { ArticleList } from '@/components/knowledge/article-card';
import { Crumbs } from '@/components/knowledge/article-parts';
import { Pagination } from '@/components/knowledge/pagination';
import { SearchBox } from '@/components/knowledge/search-box';
import { Filters } from '@/components/knowledge/topics';
import { getConfig } from '@/lib/config.server';
import { listArticles } from '@/lib/contentful/articles.server';
import { safely } from '@/lib/contentful/graphql.server';
import { getPage } from '@/lib/contentful/site.server';
import { conceptTree, findConceptBySlug, getTaxonomy } from '@/lib/contentful/taxonomy.server';
import { toListItem, toTopicView } from '@/lib/knowledge.server';
import { buildMeta } from '@/lib/meta';
import { previewHeaders } from '@/lib/preview.server';
import { requestContext } from '@/lib/request.server';
import { getAll } from '@/lib/utils';
import type { Route } from './+types/_app.articles._index';

export async function loader({ request }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  const { knowledge } = getConfig();
  const url = new URL(request.url);
  const topicSlugs = getAll(url.searchParams, 'topic');
  const types = getAll(url.searchParams, 'type').filter((t) => knowledge.recordTypes.includes(t));
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const taxonomy = await getTaxonomy(ctx.locale, ctx.preview);
  const concepts = topicSlugs.map((s) => findConceptBySlug(taxonomy, s)?.id).filter((x): x is string => !!x);
  const [result, seoPage] = await Promise.all([
    safely(() => listArticles({ ...ctx, concepts, recordTypes: types, page, pageSize: knowledge.pageSize })),
    // SEO for /articles comes from the 📄 Page with specialtyPage "Knowledge Home", when there is one.
    safely(() => getPage({ specialtyPage: 'Knowledge Home' }, ctx)),
  ]);
  if (result === undefined) throw data('Content is temporarily unavailable.', { status: 503 });
  const pageCount = Math.max(1, Math.ceil(result.total / knowledge.pageSize));
  if (page > pageCount) throw data('Not found', { status: 404 });
  return data(
    {
      articles: result.items.map((a) => toListItem(a, taxonomy)),
      total: result.total,
      page,
      pageCount,
      topics: conceptTree(taxonomy).map(toTopicView),
      recordTypes: knowledge.recordTypes,
      selectedTopics: topicSlugs,
      selectedTypes: types,
      seo: seoPage?.seo ?? null,
    },
    { headers: ctx.preview ? previewHeaders : undefined },
  );
}

export const meta: Route.MetaFunction = ({ data }) => buildMeta(data?.seo, { title: 'All articles', description: 'Browse every help article.' });

/** Only filter/page changes need a reload of this route's data. */
export function shouldRevalidate({ currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname || currentUrl.search !== nextUrl.search || defaultShouldRevalidate;
}

export default function Articles({ loaderData: d }: Route.ComponentProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <Crumbs items={[{ label: 'Help center', href: '/' }, { label: 'Articles' }]} />
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">All articles</h1>
          <p className="text-muted-foreground mt-1 text-sm">{d.total} articles</p>
        </div>
        <SearchBox className="md:max-w-md" />
      </div>
      <div className="grid gap-10 md:grid-cols-[220px_1fr]">
        <aside>
          <Filters topics={d.topics} recordTypes={d.recordTypes} selectedTopics={d.selectedTopics} selectedTypes={d.selectedTypes} />
        </aside>
        <div>
          <ArticleList articles={d.articles} empty="No articles match these filters." />
          <Pagination page={d.page} pageCount={d.pageCount} />
        </div>
      </div>
    </div>
  );
}
