/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from 'vitest';
import { contentfulSearchProvider, score, terms } from '../src';

const card = (id: string, title: string, summary = '', concepts: string[] = [], keywords: string[] = []) => ({
  sys: { id },
  title,
  slug: id,
  summary,
  keywords,
  recordType: 'FAQ',
  channels: ['Public'],
  articleNumber: null,
  publishDate: '2026-10-01',
  parentArticle: { slug: 'parent', parentArticle: { slug: 'root', parentArticle: null } },
  contentfulMetadata: { concepts: concepts.map((c) => ({ id: c })) },
});

describe('terms', () => {
  it('drops stop words and punctuation, longest first', () => {
    expect(terms('How do I reset my password?')).toEqual(['password', 'reset']);
  });
});

describe('score', () => {
  it('ranks title above summary above body', () => {
    const ts = terms('autopay');
    const t = score({ title: 'Set up autopay', summary: '', keywords: [] }, 'autopay', ts).score;
    const s = score({ title: 'Payments', summary: 'Use autopay to', keywords: [] }, 'autopay', ts).score;
    const b = score({ title: 'Payments', summary: 'Pay bills', keywords: [] }, 'autopay', ts).score;
    expect(t).toBeGreaterThan(s);
    expect(s).toBeGreaterThan(b);
  });
});

describe('contentfulSearchProvider', () => {
  const items = [
    card('a', 'Pay your invoice', 'Invoices and payments', ['sn-invoices']),
    card('b', 'Set up autopay for invoices', '', ['sn-payments']),
    card('c', 'Login help', 'invoice portal login', ['sn-login']),
  ];
  let lastVars: Record<string, unknown> = {};
  const provider = contentfulSearchProvider({
    graphql: async <T>(_q: string, vars: Record<string, unknown>) => {
      lastVars = vars;
      return { articleCollection: { items } } as T;
    },
    descendantsOf: (id) => (id === 'sn-billing' ? ['sn-billing', 'sn-invoices', 'sn-payments'] : [id]),
  });

  it('enforces channels in the query', async () => {
    await provider.search({ q: 'invoice', channels: ['Public'], locale: 'en-US' });
    expect((lastVars.where as Record<string, unknown>).channels_contains_some).toEqual(['Public']);
  });
  it('ranks, counts facets before filtering, and filters by descendant topics', async () => {
    const r = await provider.search({ q: 'invoice', channels: ['Public'], locale: 'en-US', concepts: ['sn-billing'] });
    expect(r.facets).toEqual({ 'sn-invoices': 1, 'sn-payments': 1, 'sn-login': 1 });
    expect(r.hits.map((h) => h.id)).toEqual(['a', 'b']);
    expect(r.hits[0].parentSlugs).toEqual(['root', 'parent']);
  });
  it('returns nothing for an all-stop-word query without calling Contentful', async () => {
    lastVars = {};
    const r = await provider.search({ q: 'how do I', channels: ['Public'], locale: 'en-US' });
    expect(r.hits).toEqual([]);
    expect(lastVars).toEqual({});
  });
});
