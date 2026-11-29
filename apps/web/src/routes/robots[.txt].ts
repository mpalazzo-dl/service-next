/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { env } from '@/lib/env.server';

export function loader() {
  const base = env.site.url.replace(/\/$/, '');
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /resource/',
    'Disallow: /action/',
    'Disallow: /api/',
    'Disallow: /account/',
    'Disallow: /search',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=3600' } });
}
