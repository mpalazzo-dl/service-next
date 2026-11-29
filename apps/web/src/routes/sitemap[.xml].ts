/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { listArticlePaths } from '@/lib/contentful/articles.server';
import { safely } from '@/lib/contentful/graphql.server';
import { getTaxonomy } from '@/lib/contentful/taxonomy.server';
import { getConfig } from '@/lib/config.server';
import { env } from '@/lib/env.server';
import { articlePath, topicPath } from '@/lib/urls';

/** Public articles only (anonymous channels), every topic, and the fixed pages. */
export async function loader() {
  const { site, knowledge } = getConfig();
  const base = env.site.url.replace(/\/$/, '');
  const ctx = { locale: site.defaultLocale, preview: false, channels: knowledge.publicChannels };
  const [articles, taxonomy] = await Promise.all([safely(() => listArticlePaths(ctx)), getTaxonomy(site.defaultLocale)]);
  const urls = [
    { loc: '/', lastmod: undefined as string | undefined },
    { loc: '/articles', lastmod: undefined },
    ...Object.values(taxonomy.byId).map((c) => ({ loc: topicPath(c.slug), lastmod: undefined })),
    ...(articles ?? []).map((a) => ({ loc: articlePath(a), lastmod: a.sys.publishedAt })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${base}${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml', 'Cache-Control': 'public, max-age=300' } });
}
