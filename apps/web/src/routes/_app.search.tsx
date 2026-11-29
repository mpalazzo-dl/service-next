/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { data } from 'react-router';
import { ArticleList } from '@/components/knowledge/article-card';
import { StillNeedHelp } from '@/components/knowledge/article-parts';
import { SearchBox } from '@/components/knowledge/search-box';
import { Filters } from '@/components/knowledge/topics';
import { getConfig } from '@/lib/config.server';
import { conceptTree, findConceptBySlug, getTaxonomy } from '@/lib/contentful/taxonomy.server';
import { hitToListItem, toTopicView } from '@/lib/knowledge.server';
import { previewHeaders } from '@/lib/preview.server';
import { requestContext } from '@/lib/request.server';
import { recordNoResults } from '@/lib/salesforce/signals.server';
import { search } from '@/lib/search.server';
import { getAll } from '@/lib/utils';
import type { Route } from './+types/_app.search';

export async function loader({ request }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  const { knowledge } = getConfig();
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
  const topicSlugs = getAll(url.searchParams, 'topic');
  const types = getAll(url.searchParams, 'type').filter((t) => knowledge.recordTypes.includes(t));
  const taxonomy = await getTaxonomy(ctx.locale, ctx.preview);
  const concepts = topicSlugs.map((s) => findConceptBySlug(taxonomy, s)?.id).filter((x): x is string => !!x);
  const base = { q, topics: conceptTree(taxonomy).map(toTopicView), recordTypes: knowledge.recordTypes, selectedTopics: topicSlugs, selectedTypes: types };
  if (!q) return data({ ...base, results: null, facets: {}, total: 0, provider: null, error: false });
  try {
    const r = await search({ q, channels: ctx.channels, concepts, recordTypes: types, locale: ctx.locale, preview: ctx.preview, limit: 30 });
    // Searches with no results are content gaps; report them to Salesforce (no-op when not configured).
    if (!r.total && !ctx.preview) recordNoResults(q, url.pathname).catch(() => {});
    return data(
      { ...base, results: r.hits.map((h) => hitToListItem(h, taxonomy)), facets: r.facets, total: r.total, provider: r.provider, error: false },
      { headers: ctx.preview ? previewHeaders : { 'Cache-Control': 'private, max-age=0' } },
    );
  } catch (e) {
    console.error('[search]', e);
    return data({ ...base, results: [], facets: {}, total: 0, provider: null, error: true }, { status: 503 });
  }
}

export const meta: Route.MetaFunction = ({ data }) => [
  { title: data?.q ? `“${data.q}” · Search` : 'Search' },
  { name: 'robots', content: 'noindex, follow' },
];

export default function SearchPage({ loaderData: d }: Route.ComponentProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <div className="max-w-3xl space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">Search</h1>
        <SearchBox defaultValue={d.q} autoFocus={!d.q} size="lg" />
      </div>
      {d.results && (
        <div className="grid gap-10 md:grid-cols-[220px_1fr]">
          <aside>
            <Filters
              topics={d.topics}
              recordTypes={d.recordTypes}
              selectedTopics={d.selectedTopics}
              selectedTypes={d.selectedTypes}
              counts={d.facets}
              keep={{ q: d.q }}
            />
          </aside>
          <div className="space-y-6">
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {d.error ? 'Search is temporarily unavailable.' : `${d.total} result${d.total === 1 ? '' : 's'} for “${d.q}”`}
            </p>
            <ArticleList
              articles={d.results}
              empty={
                <>
                  No articles matched “{d.q}”. Try fewer or different words, or <a className="text-primary underline" href="/articles">browse all articles</a>.
                </>
              }
            />
            <StillNeedHelp query={d.q} />
          </div>
        </div>
      )}
    </div>
  );
}
