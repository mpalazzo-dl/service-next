/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { data, redirect } from 'react-router';
import { ArticleList, RecordTypeBadge } from '@/components/knowledge/article-card';
import { ArticleFeedback, Attachments, Crumbs, StillNeedHelp, TableOfContents } from '@/components/knowledge/article-parts';
import { Link } from '@/components/link';
import { Badge } from '@/components/ui/badge';
import { getArticle, getChildArticles } from '@/lib/contentful/articles.server';
import { resolveEmbeds } from '@/lib/contentful/blocks.server';
import { safely } from '@/lib/contentful/graphql.server';
import { conceptLabels, getTaxonomy } from '@/lib/contentful/taxonomy.server';
import type { ArticlePathNode } from '@/lib/contentful/types';
import { EmbedProvider } from '@/lib/ctfl/embeds';
import { useInspector, useLive } from '@/lib/ctfl/live-preview';
import { CfRichText, headings } from '@/lib/ctfl/rich-text';
import { toListItem } from '@/lib/knowledge.server';
import { buildMeta } from '@/lib/meta';
import { PREVIEW_PARAM, previewHeaders } from '@/lib/preview.server';
import { requestContext } from '@/lib/request.server';
import { viewedArticlesCookie } from '@/lib/salesforce/deflection.server';
import { articlePath, topicPath } from '@/lib/urls';
import { formatDate } from '@/lib/utils';
import type { Route } from './+types/_app.articles.$';

export async function loader({ request, params }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  const slugs = (params['*'] ?? '').split('/').filter(Boolean);
  const leaf = slugs.at(-1);
  if (!leaf) throw redirect('/articles');
  const article = await safely(() => getArticle(leaf, ctx));
  if (article === undefined) throw data('Content is temporarily unavailable.', { status: 503 });
  // null = no such article, or not visible in this visitor's channels (indistinguishable on purpose).
  if (!article) throw data('Not found', { status: 404 });

  // Canonical URL is the full parent chain; old or partial paths redirect to it.
  const canonical = articlePath(article);
  const url = new URL(request.url);
  if (decodeURIComponent(url.pathname) !== canonical) {
    const token = url.searchParams.get(PREVIEW_PARAM);
    throw redirect(token ? `${canonical}?${PREVIEW_PARAM}=${encodeURIComponent(token)}` : canonical, 301);
  }

  const [taxonomy, embeds, children] = await Promise.all([
    getTaxonomy(ctx.locale, ctx.preview),
    resolveEmbeds(article.bodyCopy?.json, ctx),
    safely(() => getChildArticles(article.sys.id, ctx)),
  ]);
  const parents: { label: string; href: string }[] = [];
  for (let p: ArticlePathNode | null | undefined = article.parentArticle; p; p = p.parentArticle) {
    parents.unshift({ label: p.title ?? p.slug, href: articlePath(p) });
  }
  const headers = new Headers(ctx.preview ? previewHeaders : { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' });
  if (!ctx.preview) headers.append('Set-Cookie', viewedArticlesCookie(request, article.sys.id));
  return data(
    {
      article,
      embeds,
      toc: headings(article.bodyCopy?.json),
      topics: conceptLabels(taxonomy, article.contentfulMetadata.concepts).map((c) => ({ label: c.label, href: topicPath(c.slug) })),
      parents,
      children: (children ?? []).map((c) => toListItem(c, taxonomy)),
      related: article.relatedArticlesCollection.items.filter((a) => !!a).map((a) => toListItem(a!, taxonomy)),
      attachments: article.attachmentsCollection.items
        .filter((p) => !!p?.slug)
        .map((p) => ({ id: p!.sys.id, title: p!.internalTitle, href: `/resource/pdf/${p!.slug}` })),
      canonical,
    },
    { headers },
  );
}

export const meta: Route.MetaFunction = ({ data, matches }) => {
  if (!data) return [{ title: 'Article not found' }];
  const root = matches[0]?.data as { config?: { site: { url: string } } } | undefined;
  return [
    ...buildMeta(data.article.seo, { title: data.article.title, description: data.article.summary ?? undefined }),
    { tagName: 'link', rel: 'canonical', href: `${root?.config?.site.url ?? ''}${data.canonical}` },
  ];
};

export const headers: Route.HeadersFunction = ({ loaderHeaders }) => loaderHeaders;

export default function ArticlePage({ loaderData: d }: Route.ComponentProps) {
  const article = useLive(d.article);
  const cf = useInspector();
  const restricted = article.channels && !article.channels.includes('Public');
  return (
    <EmbedProvider embeds={d.embeds}>
      <div className="mx-auto max-w-6xl px-4 py-10">
        <Crumbs items={[{ label: 'Help center', href: '/' }, { label: 'Articles', href: '/articles' }, ...d.parents, { label: article.title }]} />
        <div className="mt-8 grid gap-12 lg:grid-cols-[1fr_240px]">
          <article className="min-w-0 space-y-8">
            <header className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <RecordTypeBadge type={article.recordType} />
                {restricted && <Badge variant="outline">{article.channels?.join(' · ')}</Badge>}
                {d.topics.map((t) => (
                  <Link key={t.href} to={t.href}>
                    <Badge variant="secondary" className="hover:bg-accent">
                      {t.label}
                    </Badge>
                  </Link>
                ))}
              </div>
              <h1 className="text-3xl font-semibold tracking-tight md:text-4xl" {...cf(article.sys.id, 'title')}>
                {article.title}
              </h1>
              {article.summary && (
                <p className="text-muted-foreground text-lg" {...cf(article.sys.id, 'summary')}>
                  {article.summary}
                </p>
              )}
              <p className="text-muted-foreground text-xs">
                {[article.articleNumber, article.publishDate && `Updated ${formatDate(article.publishDate)}`].filter(Boolean).join(' · ')}
              </p>
            </header>
            <div {...cf(article.sys.id, 'bodyCopy')}>
              <CfRichText document={article.bodyCopy?.json} />
            </div>
            <Attachments items={d.attachments} />
            {!!d.children.length && (
              <section className="space-y-4">
                <h2 className="text-xl font-semibold">In this section</h2>
                <ArticleList articles={d.children} />
              </section>
            )}
            <ArticleFeedback articleId={article.sys.id} articleNumber={article.articleNumber} title={article.title} />
            {!!d.related.length && (
              <section className="space-y-4">
                <h2 className="text-xl font-semibold">Related articles</h2>
                <ArticleList articles={d.related} />
              </section>
            )}
            <StillNeedHelp articleId={article.sys.id} />
          </article>
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <TableOfContents items={d.toc} />
            </div>
          </aside>
        </div>
      </div>
    </EmbedProvider>
  );
}
