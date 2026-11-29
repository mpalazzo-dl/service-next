/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { Suspense } from 'react';
import { Await, data } from 'react-router';
import { ArticleList } from '@/components/knowledge/article-card';
import { StillNeedHelp } from '@/components/knowledge/article-parts';
import { SearchBox } from '@/components/knowledge/search-box';
import { TopicGrid } from '@/components/knowledge/topics';
import { Link } from '@/components/link';
import { Skeleton } from '@/components/ui/skeleton';
import { useConfig } from '@/lib/config';
import { listArticles } from '@/lib/contentful/articles.server';
import { resolveBody } from '@/lib/contentful/blocks.server';
import { safely } from '@/lib/contentful/graphql.server';
import { getPage } from '@/lib/contentful/site.server';
import { conceptTree, getTaxonomy } from '@/lib/contentful/taxonomy.server';
import { CfPageBody } from '@/lib/ctfl/components/block';
import { EmbedProvider } from '@/lib/ctfl/embeds';
import { useLive } from '@/lib/ctfl/live-preview';
import { toListItem, toTopicView } from '@/lib/knowledge.server';
import { buildMeta } from '@/lib/meta';
import { previewHeaders } from '@/lib/preview.server';
import { requestContext } from '@/lib/request.server';
import type { Route } from './+types/_app._index';

export async function loader({ request }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  // A 📄 Page with specialtyPage "Homepage" replaces the built-in landing page.
  const page = await safely(() => getPage({ specialtyPage: 'Homepage' }, ctx));
  const headers = ctx.preview ? previewHeaders : undefined;
  if (page) {
    const body = await resolveBody(page.pageBodyCollection.items, ctx);
    return data({ kind: 'page' as const, page, ...body }, { headers });
  }
  const taxonomy = await getTaxonomy(ctx.locale, ctx.preview);
  // Recent articles stream in; the hero and topics are the critical content.
  const recent = safely(() => listArticles({ ...ctx, pageSize: 6, order: ['publishDate_DESC'] })).then(
    (r) => r?.items.map((a) => toListItem(a, taxonomy)) ?? [],
  );
  return data({ kind: 'landing' as const, topics: conceptTree(taxonomy).map(toTopicView), recent }, { headers });
}

export const meta: Route.MetaFunction = ({ data, matches }) => {
  const root = matches[0]?.data as { site?: { appName?: string } | null; config: { site: { name: string } } } | undefined;
  const name = root?.site?.appName || root?.config.site.name || 'Help Center';
  return buildMeta(data?.kind === 'page' ? data.page.seo : null, { title: name, description: `Answers and how-tos from ${name}.` });
};

export default function Home({ loaderData }: Route.ComponentProps) {
  if (loaderData.kind === 'page') return <HomePage {...loaderData} />;
  return <KnowledgeLanding topics={loaderData.topics} recent={loaderData.recent} />;
}

function HomePage({ page, blocks, embeds }: Extract<Route.ComponentProps['loaderData'], { kind: 'page' }>) {
  const live = useLive(page);
  return (
    <EmbedProvider embeds={embeds}>
      <div className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="sr-only">{live.title}</h1>
        <CfPageBody blocks={blocks} />
      </div>
    </EmbedProvider>
  );
}

function KnowledgeLanding({ topics, recent }: Pick<Extract<Route.ComponentProps['loaderData'], { kind: 'landing' }>, 'topics' | 'recent'>) {
  const config = useConfig();
  return (
    <>
      <section className="bg-hero border-b">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-16 text-center md:py-24">
          <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">How can we help?</h1>
          <p className="text-muted-foreground text-lg">Search the knowledge base or browse by topic.</p>
          {config.features.search && <SearchBox size="lg" />}
        </div>
      </section>
      <div className="mx-auto max-w-6xl space-y-16 px-4 py-12">
        {!!topics.length && (
          <section className="space-y-6">
            <h2 className="text-2xl font-semibold tracking-tight">Browse by topic</h2>
            <TopicGrid topics={topics} />
          </section>
        )}
        <section className="space-y-6">
          <div className="flex items-end justify-between">
            <h2 className="text-2xl font-semibold tracking-tight">Recently updated</h2>
            <Link to="/articles" className="text-primary text-sm font-medium hover:underline">
              All articles
            </Link>
          </div>
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Await resolve={recent}>{(items) => <ArticleList articles={items} />}</Await>
          </Suspense>
        </section>
        <StillNeedHelp />
      </div>
    </>
  );
}
