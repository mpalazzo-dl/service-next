/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Contentful webhook target (created by the installer for each public domain). Verifies the shared secret header,
 * then purges the content and taxonomy caches and tells the search provider to re-index (for providers with their
 * own index). The hack's /api/revalidate had no auth at all.
 */
import { timingSafeEqual } from 'node:crypto';
import { purgeContentCache } from '@/lib/contentful/graphql.server';
import { purgeTaxonomyCache } from '@/lib/contentful/taxonomy.server';
import { env } from '@/lib/env.server';
import { getSearch } from '@/lib/search.server';
import type { Route } from './+types/resource.revalidate';

const HEADER = 'x-service-next-webhook-secret';

function authorized(request: Request) {
  const expected = env.contentful.webhookSecret;
  const got = request.headers.get(HEADER) ?? '';
  return !!expected && got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

export async function action({ request }: Route.ActionArgs) {
  if (!authorized(request)) return new Response('Unauthorized', { status: 401 });
  const topic = request.headers.get('x-contentful-topic') ?? '';
  const body = (await request.json().catch(() => ({}))) as { sys?: { id?: string; contentType?: { sys?: { id?: string } } } };
  purgeContentCache();
  purgeTaxonomyCache();
  const id = body.sys?.id;
  if (id && body.sys?.contentType?.sys?.id === 'article') {
    const provider = await getSearch('en-US');
    if (/unpublish|delete/.test(topic)) await provider.remove?.([id]);
    else await provider.index?.([id]);
  }
  return Response.json({ ok: true, purged: true, topic });
}

export const loader = () => new Response('Method not allowed', { status: 405 });
