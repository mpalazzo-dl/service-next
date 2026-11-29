/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * "Was this article helpful?" tally, stored on the article itself (`articleFeedback` = {up, down}) so editors see it
 * in the Service Next entry sidebar without Salesforce.
 *
 * Safety rules, because this is a public endpoint that writes to the CMS:
 *  - Only `article` entries are written. Any other id is rejected after a read.
 *  - The article is re-published only when it had no pending draft changes; otherwise the count is saved to the
 *    draft and goes live with the editor's next publish. A vote never publishes someone's unfinished edits.
 *  - Version conflicts (409) and rate limits (429) are retried from a fresh read, so concurrent votes aren't lost.
 *  - Callers rate limit per client and per article (see action.article-feedback).
 *
 * Use a token from a dedicated user whose role can only edit and publish Article, not a space admin's token.
 */
import { env } from '@/lib/env.server';

export type Vote = 'up' | 'down';
export type FeedbackTally = { up: number; down: number };

const MAX_ATTEMPTS = 5;
const RETRY = new Set([409, 429]);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const isFeedbackTallyConfigured = () => !!env.contentful.feedbackToken && !!env.contentful.spaceId;

type Entry = {
  sys: { id: string; version: number; publishedVersion?: number; contentType: { sys: { id: string } } };
  fields: Record<string, Record<string, unknown>>;
  metadata?: unknown;
};

function cma(path: string, init: RequestInit = {}) {
  const { spaceId, environment, feedbackToken } = env.contentful;
  return fetch(`https://api.contentful.com/spaces/${spaceId}/environments/${environment}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${feedbackToken}`,
      'Content-Type': 'application/vnd.contentful.management.v1+json',
      ...init.headers,
    },
  });
}

function delay(res: Response, attempt: number) {
  const reset = Number(res.headers.get('x-contentful-ratelimit-reset'));
  return reset > 0 ? reset * 1000 : 150 * 2 ** attempt + Math.random() * 100;
}

export function readTally(value: unknown): FeedbackTally {
  const v = (value ?? {}) as Partial<FeedbackTally>;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  return { up: n(v.up), down: n(v.down) };
}

/** Add one vote. Returns the new tally, or `null` if `entryId` isn't an article. Throws on CMA failure. */
export async function tallyVote(entryId: string, vote: Vote): Promise<(FeedbackTally & { published: boolean }) | null> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const read = await cma(`/entries/${encodeURIComponent(entryId)}`);
    if (read.status === 404) return null;
    if (!read.ok) {
      if (RETRY.has(read.status)) {
        await wait(delay(read, attempt));
        continue;
      }
      throw new Error(`Could not read entry (${read.status})`);
    }
    const entry = (await read.json()) as Entry;
    if (entry.sys.contentType.sys.id !== 'article') return null;

    // Published with no pending changes ⇔ publishedVersion is exactly one behind version.
    const wasUpToDate = !!entry.sys.publishedVersion && entry.sys.publishedVersion === entry.sys.version - 1;
    // `articleFeedback` isn't localized, so it lives under the default locale key (take it from `title`).
    const locale = Object.keys(entry.fields.title ?? entry.fields.articleFeedback ?? { 'en-US': null })[0];
    const current = readTally(entry.fields.articleFeedback?.[locale]);
    const next = { ...current, [vote]: current[vote] + 1 };

    const write = await cma(`/entries/${entry.sys.id}`, {
      method: 'PUT',
      headers: { 'X-Contentful-Version': String(entry.sys.version) },
      body: JSON.stringify({ fields: { ...entry.fields, articleFeedback: { [locale]: next } }, metadata: entry.metadata }),
    });
    if (!write.ok) {
      if (RETRY.has(write.status)) {
        await wait(delay(write, attempt));
        continue;
      }
      throw new Error(`Could not update entry (${write.status})`);
    }
    if (!wasUpToDate) return { ...next, published: false };

    const saved = (await write.json()) as Entry;
    for (let p = 0; p < 3; p++) {
      const pub = await cma(`/entries/${entry.sys.id}/published`, {
        method: 'PUT',
        headers: { 'X-Contentful-Version': String(saved.sys.version) },
      });
      if (pub.ok) return { ...next, published: true };
      if (pub.status !== 429) break;
      await wait(delay(pub, p));
    }
    // The vote is saved on the draft; it goes live with the next publish.
    return { ...next, published: false };
  }
  throw new Error('Could not record vote (too many concurrent updates)');
}
