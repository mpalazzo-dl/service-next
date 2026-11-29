/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * 📄 PDF Document downloads at a stable site URL (/resource/pdf/{slug}) instead of a Contentful asset URL.
 */
import { safely } from '@/lib/contentful/graphql.server';
import { getPdf } from '@/lib/contentful/site.server';
import { isPreview } from '@/lib/preview.server';
import type { Route } from './+types/resource.pdf.$slug';

export async function loader({ request, params }: Route.LoaderArgs) {
  const doc = await safely(() => getPdf(params.slug, isPreview(request)));
  if (!doc?.pdf?.url) return new Response('Not found', { status: 404 });
  const upstream = await fetch(doc.pdf.url.startsWith('//') ? `https:${doc.pdf.url}` : doc.pdf.url);
  if (!upstream.ok || !upstream.body) return new Response('Not found', { status: 404 });
  const filename = (doc.pdf.fileName || `${params.slug}.pdf`).replace(/["\r\n]/g, '');
  return new Response(upstream.body, {
    headers: {
      'Content-Type': doc.pdf.contentType || 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
