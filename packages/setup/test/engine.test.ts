/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from 'vitest';
import {
  CONTENT_GROUPS,
  CONTENT_TYPE_IDS,
  compareContentType,
  contentModel,
  mergeViews,
  normalizeDomains,
  previewUrl,
  SAMPLE_CONTENT,
  serviceNextViews,
  withLocale,
} from '../src';

const article = contentModel.contentTypes.find((c) => c.id === 'article')!;
const live = (over: Partial<typeof article> = {}) => ({
  ...structuredClone(article),
  sys: { id: 'article', version: 3, publishedVersion: 2 },
  ...over,
});

describe('content model', () => {
  it('has 23 types and every type has an editor interface', () => {
    expect(CONTENT_TYPE_IDS).toHaveLength(23);
    for (const id of CONTENT_TYPE_IDS) expect(contentModel.editorInterfaces[id]).toBeDefined();
  });
  it('content groups cover every type exactly once', () => {
    const all = Object.values(CONTENT_GROUPS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...CONTENT_TYPE_IDS].sort());
  });
  it('article is Salesforce-Knowledge-shaped', () => {
    const ids = article.fields.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(['channels', 'articleNumber', 'sfArticleId', 'nextReviewDate', 'attachments']));
    expect(ids).not.toContain('channelVisibility');
    // Vote tally for the entry sidebar; read-only in the editor.
    expect(article.fields.find((f) => f.id === 'articleFeedback')).toMatchObject({ type: 'Object', disabled: true });
  });
  it('editor layouts reference every field exactly once', () => {
    for (const ct of contentModel.contentTypes) {
      const layout = contentModel.editorInterfaces[ct.id].editorLayout as { items: unknown[] }[] | undefined;
      if (!layout) continue;
      const ids: string[] = [];
      const walk = (items: unknown[]) =>
        items.forEach((i) => {
          const it = i as { fieldId?: string; items?: unknown[] };
          if (it.fieldId) ids.push(it.fieldId);
          if (it.items) walk(it.items);
        });
      walk(layout);
      expect([...ids].sort(), ct.id).toEqual(ct.fields.map((f) => f.id).sort());
    }
  });
});

describe('compareContentType', () => {
  it('absent → absent', () => expect(compareContentType(undefined, article).status).toBe('absent'));
  it('same → identical', () => expect(compareContentType(live(), article).status).toBe('identical'));
  it('missing field → compatible (added)', () => {
    const c = compareContentType(live({ fields: article.fields.filter((f) => f.id !== 'nextReviewDate') }), article);
    expect(c.status).toBe('compatible');
    expect(c.added).toEqual(['nextReviewDate']);
  });
  it('legacy hack fields are kept as extra', () => {
    const legacy = { id: 'channelVisibility', name: 'Channel Visibility', type: 'Symbol' };
    const c = compareContentType(live({ fields: [...article.fields, legacy] }), article);
    expect(c.status).toBe('compatible');
    expect(c.extra).toEqual(['channelVisibility']);
  });
  it('type change → conflict', () => {
    const fields = article.fields.map((f) => (f.id === 'summary' ? { ...f, type: 'RichText' } : f));
    const c = compareContentType(live({ fields }), article);
    expect(c.status).toBe('conflict');
    expect(c.conflicts[0].field).toBe('summary');
  });
  it('validation change → compatible (changed)', () => {
    const fields = article.fields.map((f) => (f.id === 'relatedArticles' ? { ...f, validations: [{ size: { max: 8 } }] } : f));
    expect(compareContentType(live({ fields }), article).changed.map((c) => c.field)).toEqual(['relatedArticles']);
  });
  it('re-keys default values to the default locale', () => {
    const de = withLocale(article, 'de-DE');
    expect(de.fields.find((f) => f.id === 'channels')!.defaultValue).toEqual({ 'de-DE': ['Public'] });
  });
});

describe('views', () => {
  const ours = serviceNextViews();
  it('merges without touching other folders', () => {
    const existing = {
      sys: { version: 7 },
      entryListViews: [
        { id: 'default', title: 'Views', views: [{ id: 'mine', title: 'All', contentTypeIds: [], searchFilters: [] }] },
        { id: 'status', title: 'Status', views: [] },
      ],
    };
    const merged = mergeViews(existing as never);
    const folders = merged.entryListViews!;
    expect(folders.map((f) => f.id)).toEqual(['default', 'status', 'sn-content-groups', 'sn-content-type', 'sn-record-types']);
    expect(folders[0].views[0].id).toBe('mine');
    expect(folders[0].views.map((v) => v.id)).toEqual(['mine', 'sn-page', 'sn-article', 'sn-pdfDocument']);
  });
  it('is idempotent', () => {
    const once = mergeViews({});
    const twice = mergeViews(once);
    expect(twice).toEqual(once);
  });
  it('skips a primary view the space already has (ACES spaces)', () => {
    const aces = { entryListViews: [{ id: 'default', title: 'Views', views: [{ id: 'x', title: '📄 Article', contentTypeIds: ['article'], searchFilters: [] }] }] };
    const def = mergeViews(aces as never).entryListViews![0];
    expect(def.views.filter((v) => v.contentTypeIds[0] === 'article')).toHaveLength(1);
  });
  it('record type views filter on recordType', () => {
    const rt = ours.folders.find((f) => f.id === 'sn-record-types')!;
    expect(rt.views.map((v) => v.searchFilters[0][2])).toEqual(['FAQ', 'How To', 'News', 'Technical Doc', 'Troubleshooting']);
  });
});

describe('domains and previews', () => {
  it('normalises user input', () => {
    expect(normalizeDomains('localhost:3000, https://new-service-next-site.com/ kb.example.com')).toEqual([
      'http://localhost:3000',
      'https://new-service-next-site.com',
      'https://kb.example.com',
    ]);
  });
  it('defaults to the dev URL', () => expect(normalizeDomains('  ')).toEqual(['http://localhost:3000']));
  it('dedupes', () => expect(normalizeDomains(['localhost:3000', 'http://localhost:3000/'])).toHaveLength(1));
  it('rejects garbage', () => expect(() => normalizeDomains('http://')).toThrow());
  it('builds per-type preview URLs', () => {
    expect(previewUrl('http://localhost:3000', 'article', 's3cret')).toBe(
      'http://localhost:3000/resource/cf-preview?secret=s3cret&locale={locale}&path=/articles/{entry.fields.slug}',
    );
    expect(previewUrl('https://x.com', 'banner', 's')).toContain('path=/cf-preview/entry/{entry.sys.id}');
  });
});

describe('sample content', () => {
  it('only references entries it creates', () => {
    const ids = new Set(SAMPLE_CONTENT.entries.map((e) => e.id));
    const refs: string[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') {
        const o = v as { sys?: { linkType?: string; id: string } };
        if (o.sys?.linkType === 'Entry') refs.push(o.sys.id);
        Object.values(o).forEach(walk);
      }
    };
    SAMPLE_CONTENT.entries.forEach((e) => walk(e.fields));
    expect(refs.filter((r) => !ids.has(r))).toEqual([]);
  });
  it('uses only fields that exist on the content type', () => {
    for (const e of SAMPLE_CONTENT.entries) {
      const ct = contentModel.contentTypes.find((c) => c.id === e.contentType)!;
      for (const k of Object.keys(e.fields)) expect(ct.fields.map((f) => f.id), `${e.id}.${k}`).toContain(k);
      for (const f of ct.fields.filter((x) => x.required)) expect(e.fields, `${e.id} needs ${f.id}`).toHaveProperty(f.id);
    }
  });
});

describe('views on an ACES space', () => {
  it('reuses an existing "Content Type" folder by title and skips equivalent views', () => {
    const aces = {
      entryListViews: [
        { id: 'default', title: 'Views', views: [] },
        { id: 'bkB', title: 'Content Type', views: [{ id: 'x', title: '🔷 Image', contentTypeIds: ['image'], searchFilters: [] }] },
      ],
    };
    const merged = mergeViews(aces as never).entryListViews!;
    expect(merged.filter((f) => f.title === 'Content Type')).toHaveLength(1);
    const ct = merged.find((f) => f.id === 'bkB')!;
    expect(ct.views.filter((v) => v.contentTypeIds[0] === 'image')).toHaveLength(1);
    expect(ct.views).toHaveLength(23);
  });
});
