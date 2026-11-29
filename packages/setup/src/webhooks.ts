/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { type SetupContext, spacePath } from './context';
import { normalizeDomains } from './previews';

type Webhook = { sys: { id: string; version: number }; name: string; url: string };

export const REVALIDATE_HEADER = 'x-service-next-webhook-secret';
const isLocal = (origin: string) => /^http:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(origin);

/**
 * One "publish/unpublish → revalidate" webhook per public domain (Contentful cannot call localhost). The site's
 * `/resource/revalidate` route verifies the secret header, then purges cached content and the search index.
 */
export async function configureRevalidateWebhooks(
  ctx: SetupContext,
  { domains, secret }: { domains: string | string[]; secret: string },
) {
  const origins = normalizeDomains(domains).filter((o) => !isLocal(o));
  const existing = (await ctx.request<{ items: Webhook[] }>('GET', spacePath(ctx, '/webhook_definitions?limit=100')))
    .items;
  const results: { origin: string; action: 'created' | 'updated' }[] = [];
  for (const origin of origins) {
    const name = `Service Next revalidate – ${origin.replace(/^https?:\/\//, '')}`;
    const body = {
      name,
      url: `${origin}/resource/revalidate`,
      topics: ['Entry.publish', 'Entry.unpublish', 'Entry.delete', 'ContentType.publish'],
      filters: [{ equals: [{ doc: 'sys.environment.sys.id' }, ctx.environmentId] }],
      headers: [{ key: REVALIDATE_HEADER, value: secret, secret: true }],
      active: true,
    };
    const match = existing.find((w) => w.name === name);
    if (match) {
      await ctx.request('PUT', spacePath(ctx, `/webhook_definitions/${match.sys.id}`), body, {
        'X-Contentful-Version': String(match.sys.version),
      });
      results.push({ origin, action: 'updated' });
    } else {
      await ctx.request('POST', spacePath(ctx, '/webhook_definitions'), body);
      results.push({ origin, action: 'created' });
    }
  }
  return results;
}
