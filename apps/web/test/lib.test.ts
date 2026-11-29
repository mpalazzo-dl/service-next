/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from 'vitest';
import { richTextToMarkdown } from '@/lib/agent/markdown';
import { embedRefs } from '@/lib/contentful/blocks.server';
import { gql } from '@/lib/contentful/gql';
import { articlePath, resolveLink } from '@/lib/urls';

process.env.SESSION_SECRET = 'test-secret';
const preview = await import('@/lib/preview.server');

const t = (value: string, marks: string[] = []) => ({ nodeType: 'text', value, marks: marks.map((type) => ({ type })), data: {} });
const n = (nodeType: string, content: unknown[] = [], data = {}) => ({ nodeType, content, data });

describe('urls', () => {
  it('builds nested article paths', () => {
    expect(articlePath({ slug: 'c', parentArticle: { slug: 'b', parentArticle: { slug: 'a' } } })).toBe('/articles/a/b/c');
  });
  it('derives the external icon from the link type, treating relative External Links as internal', () => {
    expect(resolveLink({ __typename: 'ExternalLink', sys: { id: 'x' }, url: 'https://x.com', target: '_blank' })).toEqual({ href: 'https://x.com', external: true, newTab: true });
    expect(resolveLink({ __typename: 'ExternalLink', sys: { id: 'x' }, url: '/support/contact' })?.external).toBe(false);
    expect(resolveLink({ __typename: 'Link', sys: { id: 'l' }, link: { __typename: 'Page', sys: { id: 'p' }, slug: 'about' } })).toEqual({ href: '/about', external: false, newTab: false });
  });
});

describe('rich text → markdown (agent grounding)', () => {
  it('keeps headings, bold, steps, links and tables', () => {
    const doc = n('document', [
      n('heading-2', [t('Reset')]),
      n('ordered-list', [n('list-item', [n('paragraph', [t('Tap '), t('Forgot', ['bold'])])]), n('list-item', [n('paragraph', [t('Check email')])])]),
      n('paragraph', [n('hyperlink', [t('docs')], { uri: 'https://x.com' })]),
      n('table', [n('table-row', [n('table-header-cell', [n('paragraph', [t('A')])]), n('table-header-cell', [n('paragraph', [t('B')])])]), n('table-row', [n('table-cell', [n('paragraph', [t('1')])]), n('table-cell', [n('paragraph', [t('2')])])])]),
    ]);
    expect(richTextToMarkdown(doc)).toBe('## Reset\n\n1. Tap **Forgot**\n2. Check email\n\n[docs](https://x.com)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
  });
});

describe('embed resolution', () => {
  it('collects embedded entries, inline embeds, hyperlinks and bare references', () => {
    const doc = n('document', [
      n('embedded-entry-block', [], { target: { sys: { id: 'blk', linkType: 'Entry' } } }),
      n('paragraph', [n('embedded-entry-inline', [], { target: { sys: { id: 'btn' } } }), n('entry-hyperlink', [t('x')], { target: { sys: { id: 'art' } } })]),
    ]);
    expect([...embedRefs([doc, { __typename: 'Modal', sys: { id: 'mdl' } }])].sort()).toEqual(['art', 'blk', 'btn', 'mdl']);
  });
  it('gql includes only the fragments a query uses, transitively', () => {
    const q = gql('query { x { ...Button } }');
    expect(q).toContain('fragment Button on Button');
    expect(q).toContain('fragment LinkTarget on Link');
    expect(q).toContain('fragment ArticlePath on Article');
    expect(q).not.toContain('fragment Accordions');
  });
});

describe('preview tokens', () => {
  it('round-trips and rejects tampering or expiry', () => {
    const token = preview.createPreviewToken();
    expect(preview.verifyPreviewToken(token)).toBe(true);
    expect(preview.verifyPreviewToken(`${token}x`)).toBe(false);
    expect(preview.verifyPreviewToken(preview.createPreviewToken(Date.now() - 9 * 3600_000))).toBe(false);
  });
  it('only redirects to same-site paths', () => {
    expect(preview.safePath('//evil.com')).toBe('/');
    expect(preview.safePath('https://evil.com')).toBe('/');
    expect(preview.safePath('/articles/x')).toBe('/articles/x');
  });
});
