/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { env } from '../env.server';

/**
 * Server-only Contentful GraphQL client. The delivery and preview tokens never reach the browser (the hack shipped
 * the preview token to the client so draft-mode components could query directly; Live Preview now updates the data
 * the loader returned instead).
 *
 * Published responses are cached in memory for `TTL_MS`; `purgeContentCache()` (called by the revalidate webhook)
 * clears it. Preview responses are never cached.
 */
const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: unknown }>();

export class ContentfulError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly errors?: unknown,
  ) {
    super(message);
  }
}

export async function cfQuery<T>(
  query: string,
  variables: Record<string, unknown> = {},
  { preview = false }: { preview?: boolean } = {},
): Promise<T> {
  const { spaceId, environment, deliveryToken, previewToken, graphqlHost } = env.contentful;
  if (!spaceId || !deliveryToken) throw new ContentfulError('Contentful is not configured (run `pnpm create-site`).');
  const vars = { ...variables, preview };
  const key = preview ? '' : JSON.stringify([query, vars]);
  const hit = key ? cache.get(key) : undefined;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;

  const res = await fetch(`${graphqlHost}/content/v1/spaces/${spaceId}/environments/${environment}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${preview ? previewToken : deliveryToken}` },
    body: JSON.stringify({ query, variables: vars }),
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: { message: string }[] };
  if (!res.ok || !json.data) {
    throw new ContentfulError(
      `Contentful GraphQL ${res.status}: ${json.errors?.map((e) => e.message).join('; ') ?? res.statusText}`,
      res.status,
      json.errors,
    );
  }
  // Partial errors (e.g. an unresolvable link) still return data; log them but keep rendering.
  if (json.errors?.length && process.env.NODE_ENV !== 'production') {
    console.warn('[contentful]', json.errors.map((e) => e.message).join('\n'));
  }
  if (key) cache.set(key, { at: Date.now(), value: json.data });
  return json.data;
}

export function purgeContentCache() {
  cache.clear();
}

/**
 * Loader convention (from storefront-next-contentful): `undefined` = Contentful unavailable (render a fallback),
 * `null` = not found (404). Never throws, so a CMS outage doesn't take the site down.
 */
export async function safely<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    console.error('[contentful]', (e as Error).message);
    return undefined;
  }
}
