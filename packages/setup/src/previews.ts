/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { emit, type SetupContext, spacePath } from './context';
import { CONTENT_TYPE_IDS } from './models';

export const DEFAULT_DEV_URL = 'http://localhost:3000';

/**
 * Normalise what a user types into a domain list: "localhost:3000, https://kb.example.com/" →
 * ["http://localhost:3000", "https://kb.example.com"]. Localhost and IPs default to http, everything else to https.
 * Duplicates are removed; an empty input falls back to the dev URL.
 */
export function normalizeDomains(input: string | string[], fallback = DEFAULT_DEV_URL): string[] {
  const parts = (Array.isArray(input) ? input : input.split(/[\s,]+/)).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const raw of parts) {
    const withScheme = /^https?:\/\//i.test(raw)
      ? raw
      : /^(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/i.test(raw)
        ? `http://${raw}`
        : `https://${raw}`;
    let url: URL;
    try {
      url = new URL(withScheme);
    } catch {
      throw new Error(`"${raw}" is not a valid domain or URL.`);
    }
    const origin = url.origin;
    if (!out.includes(origin)) out.push(origin);
  }
  return out.length ? out : [fallback];
}

/**
 * Preview URL for a content type on one domain. Everything goes through the site's preview resource route, which
 * checks the secret, turns on preview mode and redirects to `path`:
 *   article → /articles/{slug}   page → /{slug}   apps (site settings) → /   anything else → /cf-preview/entry/{id}
 */
export function previewUrl(origin: string, contentTypeId: string, secret: string): string {
  const path =
    contentTypeId === 'article'
      ? '/articles/{entry.fields.slug}'
      : contentTypeId === 'page'
        ? '/{entry.fields.slug}'
        : contentTypeId === 'apps'
          ? '/'
          : '/cf-preview/entry/{entry.sys.id}';
  return `${origin}/resource/cf-preview?secret=${encodeURIComponent(secret)}&locale={locale}&path=${path}`;
}

export const previewEnvironmentName = (origin: string) => `Service Next – ${origin.replace(/^https?:\/\//, '')}`;

type PreviewEnvironment = {
  sys: { id: string; version: number };
  name: string;
  description?: string;
  configurations: { contentType: string; url: string; enabled: boolean; example: boolean }[];
};

export function previewEnvironmentBody(origin: string, secret: string, contentTypeIds = CONTENT_TYPE_IDS) {
  return {
    name: previewEnvironmentName(origin),
    description: `Live Preview for ${origin}. Managed by Service Next — re-run "Generate Live Preview" to update.`,
    configurations: contentTypeIds.map((contentType) => ({
      contentType,
      url: previewUrl(origin, contentType, secret),
      enabled: true,
      example: false,
    })),
  };
}

export async function listPreviewEnvironments(ctx: SetupContext): Promise<PreviewEnvironment[]> {
  const res = await ctx.request<{ items: PreviewEnvironment[] }>(
    'GET',
    spacePath(ctx, '/preview_environments?limit=100'),
  );
  return res.items;
}

/**
 * Create or update one Live Preview environment per domain (matched by name, so re-running is idempotent).
 * Content preview environments are space-level: they apply to every environment of the space.
 */
export async function configurePreviews(
  ctx: SetupContext,
  { domains, secret }: { domains: string | string[]; secret: string },
) {
  if (!secret) throw new Error('A preview secret is required.');
  const origins = normalizeDomains(domains);
  const existing = await listPreviewEnvironments(ctx);
  const results: { origin: string; id: string; action: 'created' | 'updated' }[] = [];
  for (const origin of origins) {
    const body = previewEnvironmentBody(origin, secret);
    const match = existing.find((p) => p.name === body.name);
    emit(ctx, 'previews', 'progress', `${match ? 'Updating' : 'Creating'} ${body.name}`);
    if (match) {
      // Keep configurations for content types Service Next doesn't own (custom types added later).
      const ours = new Set(body.configurations.map((c) => c.contentType));
      body.configurations.push(...match.configurations.filter((c) => !ours.has(c.contentType)));
      await ctx.request('PUT', spacePath(ctx, `/preview_environments/${match.sys.id}`), body, {
        'X-Contentful-Version': String(match.sys.version),
      });
      results.push({ origin, id: match.sys.id, action: 'updated' });
    } else {
      const created = await ctx.request<PreviewEnvironment>('POST', spacePath(ctx, '/preview_environments'), body);
      results.push({ origin, id: created.sys.id, action: 'created' });
    }
  }
  return results;
}

/** A URL-safe random secret, using Web Crypto (available in browsers and Node ≥ 19). */
export function generateSecret(bytes = 24): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return btoa(String.fromCharCode(...buf))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
