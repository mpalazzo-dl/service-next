/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Builds packages/setup/src/seed/brightline.json — the sample Knowledge Base the installer can seed — from the
 * Brightline Solar Salesforce Knowledge corpus (the same articles the companion Salesforce seed org loads).
 *
 *   pnpm --filter @service-next/cli build:seed <path/to/brightline-kb.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenTopics } from '../../setup/src/models/topics.ts';
import { htmlToRichText } from '../src/lib/html-to-rich-text.ts';

type CorpusArticle = {
  type: 'FAQ' | 'Procedure' | 'News';
  slug: string;
  category: string;
  title: string;
  summary: string;
  question?: string;
  answer?: string;
  body?: string;
  abstract?: string;
  audience?: string;
};

const here = dirname(fileURLToPath(import.meta.url));
const corpusPath = process.argv[2];
if (!corpusPath) throw new Error('Usage: build-seed <brightline-kb.json>');
const corpus = JSON.parse(readFileSync(corpusPath, 'utf8')) as { articles: CorpusArticle[] };

const byNotation = new Map(flattenTopics().map((t) => [t.label, t.id]));
const conceptFor = (category: string) => byNotation.get(category) ?? byNotation.get(category.replace('_', ' '));

// Pick one FAQ and one Procedure per category, plus News, for ~20 articles covering every topic and record type.
const picked: CorpusArticle[] = [];
const categories = [...new Set(corpus.articles.map((a) => a.category))];
for (const c of categories) {
  for (const type of ['FAQ', 'Procedure'] as const) {
    const a = corpus.articles.find((x) => x.category === c && x.type === type);
    if (a) picked.push(a);
  }
}
picked.push(...corpus.articles.filter((a) => a.type === 'News').slice(0, 3));

const entryId = (slug: string) => `sn-${slug}`.slice(0, 64).replace(/-+$/, '');
const slugs = new Set(picked.map((a) => a.slug));

const recordType = (a: CorpusArticle) =>
  a.type === 'News'
    ? 'News'
    : a.type === 'Procedure'
      ? a.category === 'Partner API'
        ? 'Technical Doc'
        : 'How To'
      : a.category === 'Alerts'
        ? 'Troubleshooting'
        : 'FAQ';
const channels = (a: CorpusArticle) =>
  a.category === 'Partner API' ? ['Public', 'Partner'] : a.category === 'Profile' && a.type === 'Procedure' ? ['Customer'] : ['Public'];

const link = (id: string) => ({ sys: { type: 'Link', linkType: 'Entry', id } });

type SeedEntry = { id: string; contentType: string; fields: Record<string, unknown>; concepts?: string[] };
const entries: SeedEntry[] = [];

picked.forEach((a, i) => {
  const id = entryId(a.slug);
  const html = a.type === 'FAQ' ? `<blockquote>${a.question ?? ''}</blockquote>${a.answer ?? ''}` : (a.body ?? a.answer ?? '');
  const bodyCopy = htmlToRichText(html, {
    resolveLink: (href) => {
      const m = href.match(/\/articles\/Knowledge\/([^/?#]+)/);
      if (m) return slugs.has(m[1]) ? { entryId: entryId(m[1]) } : null;
      return /^https?:\/\//.test(href) ? { url: href } : null;
    },
    resolveImage: () => null,
  });
  const siblings = picked.filter((b) => b !== a && b.category === a.category).map((b) => link(entryId(b.slug)));
  const faqParent =
    a.type === 'Procedure' ? picked.find((b) => b.category === a.category && b.type === 'FAQ') : undefined;
  entries.push({
    id: `${id}-seo`.slice(0, 64),
    contentType: 'metadata',
    fields: {
      internalTitle: `SEO · ${a.title}`.slice(0, 255),
      title: a.title.slice(0, 60),
      description: a.summary.slice(0, 160),
      searchEngineVisibility: 'follow',
      searchIndex: 'index',
    },
  });
  entries.push({
    id,
    contentType: 'article',
    concepts: [conceptFor(a.category)].filter((x): x is string => !!x),
    fields: {
      title: a.title,
      slug: a.slug,
      publishDate: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10),
      summary: a.summary,
      bodyCopy,
      keywords: [a.category.toLowerCase()],
      seo: link(`${id}-seo`.slice(0, 64)),
      relatedArticles: siblings.slice(0, 3),
      ...(faqParent && { parentArticle: link(entryId(faqParent.slug)) }),
      recordType: recordType(a),
      channels: channels(a),
      articleNumber: `KB-${String(1001 + i)}`,
      // Demo tallies so the "Was this article helpful?" sidebar has something to show (deterministic per article).
      articleFeedback: demoFeedback(i),
    },
  });
});

function demoFeedback(i: number) {
  const up = 8 + ((i * 37) % 90);
  return { up, down: Math.round(up * (0.05 + ((i * 13) % 40) / 100)) };
}

// --- Site settings and navigation (🌐 Apps). Internal routes use relative External Links (no external icon). ---
const ext = (id: string, title: string, url: string, target = '_self'): SeedEntry => ({
  id,
  contentType: 'externalLink',
  fields: { internalTitle: title, link: url, target },
});
const menu = (id: string, title: string, linkId: string): SeedEntry => ({
  id,
  contentType: 'menuItem',
  fields: { internalTitle: title, title, link: link(linkId) },
});
entries.push(
  ext('sn-link-articles', 'Articles', '/articles'),
  ext('sn-link-search', 'Search', '/search'),
  ext('sn-link-contact', 'Contact support', '/support/contact'),
  ext('sn-link-status', 'System status', 'https://status.example.com', '_blank'),
  ext('sn-link-privacy', 'Privacy', 'https://example.com/privacy', '_blank'),
  ext('sn-link-terms', 'Terms', 'https://example.com/terms', '_blank'),
  menu('sn-menu-articles', 'Articles', 'sn-link-articles'),
  menu('sn-menu-search', 'Search', 'sn-link-search'),
  menu('sn-menu-contact', 'Contact support', 'sn-link-contact'),
  menu('sn-menu-status', 'System status', 'sn-link-status'),
  menu('sn-menu-privacy', 'Privacy', 'sn-link-privacy'),
  menu('sn-menu-terms', 'Terms', 'sn-link-terms'),
  {
    id: 'sn-button-contact',
    contentType: 'button',
    fields: { internalTitle: 'Header · Contact support', title: 'Contact support', link: link('sn-link-contact'), buttonStyle: 'Primary Outline' },
  },
  {
    id: 'sn-site',
    contentType: 'apps',
    fields: {
      appName: 'Brightline Help Center',
      appId: 'service-next',
      mainNavigation: [link('sn-menu-articles'), link('sn-menu-search')],
      secondaryNavigation: [link('sn-button-contact')],
      footerNavigation: [link('sn-menu-articles'), link('sn-menu-contact'), link('sn-menu-status')],
      privacyNavigation: [link('sn-menu-privacy'), link('sn-menu-terms')],
      copyrightText: '© 2026 Brightline Solar (sample content)',
    },
  },
);

const out = resolve(here, '../../setup/src/seed/brightline.json');
writeFileSync(out, `${JSON.stringify({ name: 'Brightline Solar', entries }, null, 2)}\n`);
console.log(`Wrote ${entries.length} entries (${picked.length} articles) → ${out}`);
