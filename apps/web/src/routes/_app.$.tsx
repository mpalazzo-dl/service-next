/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * 📄 Pages at /{slug}. Anything else falls through to a 404 (the root ErrorBoundary).
 */
import { data, redirect } from 'react-router';
import { resolveBody } from '@/lib/contentful/blocks.server';
import { safely } from '@/lib/contentful/graphql.server';
import { getPage } from '@/lib/contentful/site.server';
import { CfPageBody } from '@/lib/ctfl/components/block';
import { EmbedProvider } from '@/lib/ctfl/embeds';
import { useLive } from '@/lib/ctfl/live-preview';
import { buildMeta } from '@/lib/meta';
import { previewHeaders } from '@/lib/preview.server';
import { requestContext } from '@/lib/request.server';
import type { Route } from './+types/_app.$';

export async function loader({ request, params }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  const slug = (params['*'] ?? '').split('/').filter(Boolean).at(-1);
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) throw data('Not found', { status: 404 });
  const page = await safely(() => getPage({ slug }, ctx));
  if (page === undefined) throw data('Content is temporarily unavailable.', { status: 503 });
  if (!page) throw data('Not found', { status: 404 });
  // Specialty pages have fixed routes.
  if (page.specialtyPage === 'Homepage') throw redirect('/', 301);
  if (page.specialtyPage === 'Knowledge Home') throw redirect('/articles', 301);
  const body = await resolveBody(page.pageBodyCollection.items, ctx);
  return data({ page, ...body }, { headers: ctx.preview ? previewHeaders : { 'Cache-Control': 'public, max-age=60, s-maxage=300' } });
}

export const meta: Route.MetaFunction = ({ data }) => (data ? buildMeta(data.page.seo, { title: data.page.title }) : [{ title: 'Not found' }]);
export const headers: Route.HeadersFunction = ({ loaderHeaders }) => loaderHeaders;

export default function CmsPage({ loaderData }: Route.ComponentProps) {
  const page = useLive(loaderData.page);
  return (
    <EmbedProvider embeds={loaderData.embeds}>
      <div className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="mb-10 text-4xl font-semibold tracking-tight">{page.title}</h1>
        <CfPageBody blocks={loaderData.blocks} />
      </div>
    </EmbedProvider>
  );
}
