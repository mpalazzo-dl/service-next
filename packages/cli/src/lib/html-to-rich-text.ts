/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { type HTMLElement, type Node, NodeType, parse } from 'node-html-parser';

/**
 * Salesforce Knowledge HTML → Contentful rich text. Unlike the hack's turndown → markdown → rich text pipeline this
 * keeps tables and lets the caller turn Knowledge links into entry hyperlinks and images into assets.
 */
type Mark = { type: string };
export type RtText = { nodeType: 'text'; value: string; marks: Mark[]; data: Record<string, never> };
export type RtNode = { nodeType: string; data: Record<string, unknown>; content: (RtNode | RtText)[] };
export type RtDocument = RtNode & { nodeType: 'document' };

export type ConvertOptions = {
  /** Return an entry id for a Knowledge link href to make an entry hyperlink, or a URL to rewrite it, or null to drop it. */
  resolveLink?: (href: string) => { entryId: string } | { url: string } | null;
  /** Return an asset id for an <img> src to embed it; return null to drop the image. */
  resolveImage?: (src: string, alt: string) => string | null;
};

const MARKS: Record<string, string> = {
  b: 'bold',
  strong: 'bold',
  i: 'italic',
  em: 'italic',
  u: 'underline',
  code: 'code',
  sup: 'superscript',
  sub: 'subscript',
  s: 'strikethrough',
  strike: 'strikethrough',
  del: 'strikethrough',
};
const HEADINGS: Record<string, string> = {
  h1: 'heading-2',
  h2: 'heading-2',
  h3: 'heading-3',
  h4: 'heading-4',
  h5: 'heading-5',
  h6: 'heading-6',
};
const BLOCK_TAGS = new Set([
  'p',
  'div',
  'section',
  'article',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'img',
  'pre',
  ...Object.keys(HEADINGS),
]);

const text = (value: string, marks: Mark[] = []): RtText => ({ nodeType: 'text', value, marks, data: {} });
const node = (nodeType: string, content: (RtNode | RtText)[] = [], data: Record<string, unknown> = {}): RtNode => ({
  nodeType,
  data,
  content,
});
const paragraph = (content: (RtNode | RtText)[] = []) => node('paragraph', content.length ? content : [text('')]);

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

const tag = (n: Node) => (n.nodeType === NodeType.ELEMENT_NODE ? (n as HTMLElement).rawTagName?.toLowerCase() : '');

export function htmlToRichText(html: string, opts: ConvertOptions = {}): RtDocument {
  const root = parse(html, { comment: false, blockTextElements: { pre: true } });
  const content = blocks(root.childNodes, opts);
  return { nodeType: 'document', data: {}, content: content.length ? content : [paragraph()] };
}

/** Convert a list of sibling nodes into block nodes, wrapping runs of inline content in paragraphs. */
function blocks(nodes: Node[], opts: ConvertOptions): RtNode[] {
  const out: RtNode[] = [];
  let inline: (RtNode | RtText)[] = [];
  const flush = () => {
    const trimmed = trimInline(inline);
    if (trimmed.length) out.push(paragraph(trimmed));
    inline = [];
  };
  for (const n of nodes) {
    const t = tag(n);
    if (n.nodeType === NodeType.ELEMENT_NODE && BLOCK_TAGS.has(t)) {
      flush();
      out.push(...block(n as HTMLElement, opts));
    } else {
      inline.push(...inlines(n, [], opts));
    }
  }
  flush();
  return out;
}

function block(el: HTMLElement, opts: ConvertOptions): RtNode[] {
  const t = tag(el);
  if (HEADINGS[t]) return [node(HEADINGS[t], nonEmpty(trimInline(inlineChildren(el, opts))))];
  switch (t) {
    case 'p':
      return blocks(el.childNodes, opts);
    case 'div':
    case 'section':
    case 'article':
      return blocks(el.childNodes, opts);
    case 'pre':
      return [paragraph([text(decode(el.text), [{ type: 'code' }])])];
    case 'hr':
      return [node('hr')];
    case 'blockquote': {
      const inner = blocks(el.childNodes, opts).filter((b) => b.nodeType === 'paragraph');
      return [node('blockquote', inner.length ? inner : [paragraph()])];
    }
    case 'ul':
    case 'ol': {
      const items = el.childNodes
        .filter((c) => tag(c) === 'li')
        .map((li) => node('list-item', listItemContent(li as HTMLElement, opts)));
      return items.length ? [node(t === 'ul' ? 'unordered-list' : 'ordered-list', items)] : [];
    }
    case 'li':
      return [node('unordered-list', [node('list-item', listItemContent(el, opts))])];
    case 'table':
      return table(el, opts);
    case 'img': {
      const id = opts.resolveImage?.(el.getAttribute('src') ?? '', el.getAttribute('alt') ?? '');
      return id ? [node('embedded-asset-block', [], { target: { sys: { id, type: 'Link', linkType: 'Asset' } } })] : [];
    }
    default:
      return blocks(el.childNodes, opts);
  }
}

/** List items may contain paragraphs and nested lists only. */
function listItemContent(li: HTMLElement, opts: ConvertOptions): RtNode[] {
  const content = blocks(li.childNodes, opts).flatMap((b) =>
    ['paragraph', 'unordered-list', 'ordered-list'].includes(b.nodeType)
      ? [b]
      : b.nodeType.startsWith('heading')
        ? [paragraph(b.content)]
        : [],
  );
  return content.length ? content : [paragraph()];
}

function table(el: HTMLElement, opts: ConvertOptions): RtNode[] {
  const rows = el.querySelectorAll('tr');
  const out = rows.map((tr) =>
    node(
      'table-row',
      tr.childNodes
        .filter((c) => ['td', 'th'].includes(tag(c)))
        .map((cell) => {
          const paras = blocks((cell as HTMLElement).childNodes, opts).filter((b) => b.nodeType === 'paragraph');
          return node(tag(cell) === 'th' ? 'table-header-cell' : 'table-cell', paras.length ? paras : [paragraph()]);
        }),
    ),
  );
  const valid = out.filter((r) => r.content.length);
  return valid.length ? [node('table', valid)] : [];
}

function inlineChildren(el: HTMLElement, opts: ConvertOptions, marks: Mark[] = []): (RtNode | RtText)[] {
  return el.childNodes.flatMap((c) => inlines(c, marks, opts));
}

function inlines(n: Node, marks: Mark[], opts: ConvertOptions): (RtNode | RtText)[] {
  if (n.nodeType === NodeType.TEXT_NODE) {
    const value = decode(n.rawText).replace(/\s+/g, ' ');
    return value ? [text(value, marks)] : [];
  }
  if (n.nodeType !== NodeType.ELEMENT_NODE) return [];
  const el = n as HTMLElement;
  const t = tag(el);
  if (t === 'br') return [text('\n', marks)];
  if (MARKS[t]) {
    const type = MARKS[t];
    return inlineChildren(el, opts, marks.some((m) => m.type === type) ? marks : [...marks, { type }]);
  }
  if (t === 'a') {
    const children = inlineChildren(el, opts, marks).filter((c): c is RtText => c.nodeType === 'text');
    const href = el.getAttribute('href') ?? '';
    const resolved = opts.resolveLink ? opts.resolveLink(href) : { url: href };
    if (!resolved || !children.length) return children;
    if ('entryId' in resolved) {
      return [node('entry-hyperlink', children, { target: { sys: { id: resolved.entryId, type: 'Link', linkType: 'Entry' } } })];
    }
    return [node('hyperlink', children, { uri: resolved.url })];
  }
  return inlineChildren(el, opts, marks);
}

function trimInline(content: (RtNode | RtText)[]): (RtNode | RtText)[] {
  const merged: (RtNode | RtText)[] = [];
  for (const c of content) {
    const prev = merged[merged.length - 1];
    if (c.nodeType === 'text' && prev?.nodeType === 'text' && JSON.stringify((prev as RtText).marks) === JSON.stringify((c as RtText).marks)) {
      merged[merged.length - 1] = text((prev as RtText).value + (c as RtText).value, (prev as RtText).marks);
    } else merged.push(c);
  }
  const first = merged[0];
  if (first?.nodeType === 'text') merged[0] = text((first as RtText).value.replace(/^\s+/, ''), (first as RtText).marks);
  const last = merged[merged.length - 1];
  if (last?.nodeType === 'text')
    merged[merged.length - 1] = text((last as RtText).value.replace(/\s+$/, ''), (last as RtText).marks);
  return merged.filter((c) => c.nodeType !== 'text' || (c as RtText).value !== '');
}

const nonEmpty = (c: (RtNode | RtText)[]) => (c.length ? c : [text('')]);
