/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { type SetupContext, spacePath } from './context';

type ApiKey = {
  sys: { id: string; version: number };
  name: string;
  accessToken: string;
  environments: { sys: { id: string } }[];
  preview_api_key?: { sys: { id: string } };
};

export type DeliveryKeys = { name: string; deliveryToken: string; previewToken: string; created: boolean };

/**
 * Get (or create) a Content Delivery + Preview API key pair for the site, scoped to the target environment.
 * Matched by name, so re-running reuses the key and adds the environment to it if needed.
 */
export async function ensureDeliveryKeys(
  ctx: SetupContext,
  name = `Service Next – ${ctx.environmentId}`,
): Promise<DeliveryKeys> {
  const envLink = { sys: { type: 'Link', linkType: 'Environment', id: ctx.environmentId } };
  const keys = await ctx.request<{ items: ApiKey[] }>('GET', spacePath(ctx, '/api_keys?limit=100'));
  let key = keys.items.find((k) => k.name === name);
  let created = false;
  if (!key) {
    key = await ctx.request<ApiKey>('POST', spacePath(ctx, '/api_keys'), {
      name,
      description: 'Used by the Service Next site (delivery + preview). Created by the Service Next installer.',
      environments: [envLink],
    });
    created = true;
  } else if (!key.environments.some((e) => e.sys.id === ctx.environmentId)) {
    key = await ctx.request<ApiKey>(
      'PUT',
      spacePath(ctx, `/api_keys/${key.sys.id}`),
      { name: key.name, environments: [...key.environments, envLink] },
      { 'X-Contentful-Version': String(key.sys.version) },
    );
  }
  const previewId = key.preview_api_key?.sys.id;
  if (!previewId) throw new Error(`API key "${name}" has no preview key.`);
  const preview = await ctx.request<{ accessToken: string }>('GET', spacePath(ctx, `/preview_api_keys/${previewId}`));
  return { name, deliveryToken: key.accessToken, previewToken: preview.accessToken, created };
}
