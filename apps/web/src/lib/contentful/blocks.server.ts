/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { BLOCK_SPREADS } from './fragments';
import { gql } from './gql';
import { cfQuery } from './graphql.server';
import type { CfAsset, CfBlock, CfButton, CfLinkText, Entry, LinkTargetEntry, RichText } from './types';

export type CfModal = { __typename: 'Modal'; sys: { id: string }; modalHeader?: string | null; modalBodyCollection?: { items: { __typename: string; sys: { id: string } }[] } };
export type Embed = CfBlock | CfButton | CfLinkText | LinkTargetEntry | CfModal | (CfAsset & { __typename: 'Asset' });
/** Resolved embeds (blocks and inline buttons/links) keyed by entry id. Renderers look references up here. */
export type EmbedMap = Record<string, Embed>;

const BATCH = gql(/* GraphQL */ `
  query Embeds($ids: [String]!, $preview: Boolean!, $locale: String!, $limit: Int!) {
    entryCollection(where: { sys: { id_in: $ids } }, limit: $limit, preview: $preview, locale: $locale) {
      items { __typename sys { id } ${BLOCK_SPREADS} }
    }
  }
`);

/** Batch size. With json-only rich text a 20-entry batch of the heaviest blocks stays under the 11k limit. */
const CHUNK = 20;
/** page → section → accordions → inline link: four levels covers every nesting the model allows. */
const MAX_DEPTH = 4;

const EMBED_NODES = new Set(['embedded-entry-block', 'embedded-entry-inline', 'entry-hyperlink']);

const ASSETS = /* GraphQL */ `
  query Assets($ids: [String]!, $preview: Boolean!, $locale: String!, $limit: Int!) {
    assetCollection(where: { sys: { id_in: $ids } }, limit: $limit, preview: $preview, locale: $locale) {
      items { sys { id } url title description width height contentType }
    }
  }
`;

/** Asset ids from `embedded-asset-block` nodes (images in imported Salesforce articles). */
export function assetRefs(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) assetRefs(v, out);
  else if (value && typeof value === 'object') {
    const o = value as { nodeType?: string; data?: { target?: { sys?: { id?: string } } } };
    if (o.nodeType === 'embedded-asset-block' && o.data?.target?.sys?.id) out.add(o.data.target.sys.id);
    for (const v of Object.values(value)) assetRefs(v, out);
  }
  return out;
}

/**
 * Every entry id referenced from rich text anywhere inside a value: embedded blocks, inline embeds and entry
 * hyperlinks, read straight from the rich text JSON (`data.target.sys.id`), plus bare references — objects that are
 * exactly `{ __typename, sys }`, such as page body items, modal bodies and a button's modal.
 */
export function embedRefs(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) embedRefs(v, out);
  else if (value && typeof value === 'object') {
    const o = value as { nodeType?: string; data?: { target?: { sys?: { id?: string; linkType?: string } } } } & Record<string, unknown>;
    const target = o.data?.target?.sys;
    if (o.nodeType && EMBED_NODES.has(o.nodeType) && target?.id) out.add(target.id);
    const keys = Object.keys(o);
    if (keys.length === 2 && typeof o.__typename === 'string' && (o.sys as { id?: string })?.id) out.add((o.sys as { id: string }).id);
    const entries = (o.links as RichText['links'])?.entries;
    for (const ref of [...(entries?.block ?? []), ...(entries?.inline ?? [])]) if (ref?.sys?.id) out.add(ref.sys.id);
    for (const [k, v] of Object.entries(o)) if (k !== 'links') embedRefs(v, out);
  }
  return out;
}

/**
 * Resolve embed references level by level, each level in parallel batches. Unknown or unpublished ids are simply
 * missing from the map and the renderer skips them. A typical article or page costs 1–3 extra requests.
 */
export async function resolveEmbeds(root: unknown, a: { locale: string; preview: boolean }): Promise<EmbedMap> {
  const map: EmbedMap = {};
  let pending = [...embedRefs(root)];
  const assetIds = [...assetRefs(root)];
  const assets = assetIds.length
    ? cfQuery<{ assetCollection: { items: (CfAsset | null)[] } }>(ASSETS, { ids: assetIds.slice(0, 100), locale: a.locale, limit: Math.min(100, assetIds.length) }, { preview: a.preview })
    : null;
  for (let level = 0; level < MAX_DEPTH && pending.length; level++) {
    const chunks: string[][] = [];
    for (let i = 0; i < pending.length; i += CHUNK) chunks.push(pending.slice(i, i + CHUNK));
    const results = await Promise.all(
      chunks.map((ids) =>
        cfQuery<{ entryCollection: { items: (Embed | null)[] } }>(
          BATCH,
          { ids, locale: a.locale, limit: ids.length },
          { preview: a.preview },
        ),
      ),
    );
    const found = results.flatMap((r) => r.entryCollection.items).filter((b): b is Embed => !!b?.sys);
    for (const b of found) map[b.sys.id] = b;
    pending = [...embedRefs(found)].filter((id) => !map[id]);
  }
  for (const asset of (await assets)?.assetCollection.items ?? []) if (asset) map[asset.sys.id] = { __typename: 'Asset', ...asset } as Embed;
  return map;
}

/** Page body references + their ids for resolveEmbeds(). */
export const refIds = (refs: (Entry | null)[]) => refs.filter((r): r is Entry => !!r).map((r) => r.sys.id);

/** Resolve a list of top-level references (page body) and return them in order with the embed map. */
export async function resolveBody(refs: (Entry | null)[], a: { locale: string; preview: boolean }) {
  const ids = refIds(refs);
  const map = await resolveEmbeds({ links: { entries: { block: ids.map((id) => ({ sys: { id } })) } } }, a);
  const blocks = ids.map((id) => map[id]).filter((b) => !!b && !['Button', 'LinkText', 'Article', 'Page', 'PdfDocument', 'Modal', 'Asset'].includes(b.__typename)) as CfBlock[];
  return { blocks, embeds: map };
}
