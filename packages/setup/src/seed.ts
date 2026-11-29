/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { emit, envPath, type SetupContext } from './context';
import brightline from './seed/brightline.json' with { type: 'json' };
import { isCmaError, isNotFound } from './transport';

export type SeedEntry = { id: string; contentType: string; fields: Record<string, unknown>; concepts?: string[] };
export type SeedSet = { name: string; entries: SeedEntry[] };

/** Sample Knowledge Base: Brightline Solar, ~23 articles across every record type and topic. Regenerate with `build:seed`. */
export const SAMPLE_CONTENT = brightline as SeedSet;

type Versioned = { sys: { id: string; version: number; publishedVersion?: number } };
type BulkAction = { sys: { id: string; status: 'created' | 'inProgress' | 'succeeded' | 'failed' }; error?: unknown };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Create the sample entries, then publish them together with one bulk action (articles link to each other, and
 * Contentful refuses to publish an entry whose links aren't published, so one-by-one publishing can't work).
 * Existing entries with the same id are left alone unless `overwrite` is set, so re-running never clobbers an
 * editor's changes. Concepts are attached only when `withTopics` (taxonomy installed).
 */
export async function installSampleContent(
  ctx: SetupContext,
  {
    overwrite = false,
    withTopics = true,
    seed = SAMPLE_CONTENT,
  }: { overwrite?: boolean; withTopics?: boolean; seed?: SeedSet } = {},
) {
  const locale = ctx.defaultLocale ?? 'en-US';
  const counts = { created: 0, updated: 0, skipped: 0, published: 0 };
  const toPublish: Versioned[] = [];
  for (const [i, e] of seed.entries.entries()) {
    const path = envPath(ctx, `/entries/${e.id}`);
    let existing: Versioned | undefined;
    try {
      existing = await ctx.request<Versioned>('GET', path);
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
    if (existing && !overwrite) {
      counts.skipped++;
      // A previous run may have stopped before publishing.
      if (!existing.sys.publishedVersion) toPublish.push(existing);
      continue;
    }
    emit(ctx, 'sample', 'progress', `${i + 1}/${seed.entries.length} ${e.contentType} ${e.id}`);
    const body = {
      fields: Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, { [locale]: v }])),
      metadata: {
        tags: [],
        concepts: withTopics
          ? (e.concepts ?? []).map((id) => ({ sys: { id, type: 'Link', linkType: 'TaxonomyConcept' } }))
          : [],
      },
    };
    const headers: Record<string, string> = existing
      ? { 'X-Contentful-Version': String(existing.sys.version) }
      : { 'X-Contentful-Content-Type': e.contentType };
    let saved: Versioned;
    try {
      saved = await ctx.request<Versioned>('PUT', path, body, headers);
    } catch (err) {
      // Topic concepts that don't exist in this organization are rejected; keep the entry, drop its topics.
      if (!(isCmaError(err) && err.status === 422 && body.metadata.concepts.length)) throw err;
      saved = await ctx.request<Versioned>(
        'PUT',
        path,
        { ...body, metadata: { ...body.metadata, concepts: [] } },
        headers,
      );
    }
    toPublish.push(saved);
    if (existing) counts.updated++;
    else counts.created++;
  }
  for (let i = 0; i < toPublish.length; i += 200) {
    const batch = toPublish.slice(i, i + 200);
    emit(ctx, 'sample', 'progress', `Publishing ${batch.length} entries`);
    await bulkPublish(ctx, batch);
    counts.published += batch.length;
  }
  return counts;
}

/** Publish up to 200 entries atomically with the Bulk Actions API and wait for the result. */
export async function bulkPublish(ctx: SetupContext, entries: Versioned[]) {
  if (!entries.length) return;
  const action = await ctx.request<BulkAction>('POST', envPath(ctx, '/bulk_actions/publish'), {
    entities: {
      sys: { type: 'Array' },
      items: entries.map((e) => ({ sys: { type: 'Link', linkType: 'Entry', id: e.sys.id, version: e.sys.version } })),
    },
  });
  for (let attempt = 0; attempt < 120; attempt++) {
    const status = await ctx.request<BulkAction>('GET', envPath(ctx, `/bulk_actions/actions/${action.sys.id}`));
    if (status.sys.status === 'succeeded') return;
    if (status.sys.status === 'failed') {
      throw Object.assign(new Error('Bulk publish failed. Run again, or publish the sample entries in the web app.'), {
        details: status.error,
      });
    }
    await sleep(1000);
  }
  throw new Error('Bulk publish timed out; check the entries in the web app.');
}
