/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Contentful rich text → Markdown for LLM grounding (Agentforce, MCP). Markdown keeps structure (headings, steps,
 * tables) that plain text loses, which matters for procedural answers.
 */
type Node = { nodeType: string; value?: string; marks?: { type: string }[]; data?: Record<string, unknown>; content?: Node[] };

const inline = (n: Node): string => {
  if (n.nodeType === 'text') {
    let v = n.value ?? '';
    if (!v.trim()) return v;
    for (const m of n.marks ?? []) {
      if (m.type === 'bold') v = `**${v}**`;
      else if (m.type === 'italic') v = `_${v}_`;
      else if (m.type === 'code') v = `\`${v}\``;
    }
    return v;
  }
  const inner = (n.content ?? []).map(inline).join('');
  if (n.nodeType === 'hyperlink') return `[${inner}](${(n.data as { uri?: string })?.uri ?? ''})`;
  return inner;
};

function block(n: Node, depth = 0): string {
  const kids = n.content ?? [];
  switch (n.nodeType) {
    case 'document':
      return kids.map((k) => block(k)).filter(Boolean).join('\n\n');
    case 'paragraph':
      return kids.map(inline).join('').trim();
    case 'heading-1':
    case 'heading-2':
    case 'heading-3':
    case 'heading-4':
    case 'heading-5':
    case 'heading-6':
      return `${'#'.repeat(Math.max(2, Number(n.nodeType.slice(-1))))} ${kids.map(inline).join('').trim()}`;
    case 'unordered-list':
    case 'ordered-list':
      return kids
        .map((li, i) => {
          const [first, ...rest] = (li.content ?? []).map((c) => block(c, depth + 1));
          const bullet = n.nodeType === 'ordered-list' ? `${i + 1}.` : '-';
          const pad = '  '.repeat(depth);
          return [`${pad}${bullet} ${first ?? ''}`, ...rest.map((r) => r.replace(/^/gm, `${pad}  `))].join('\n');
        })
        .join('\n');
    case 'blockquote':
      return kids.map((k) => block(k)).join('\n').replace(/^/gm, '> ');
    case 'hr':
      return '---';
    case 'table': {
      const rows = kids.map((r) => (r.content ?? []).map((c) => (c.content ?? []).map((p) => block(p)).join(' ').replace(/\|/g, '\\|')));
      if (!rows.length) return '';
      const width = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
      return [line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
    }
    default:
      // Embedded entries (accordions, code, video…) aren't expanded; the article URL is always returned as citation.
      return '';
  }
}

export function richTextToMarkdown(doc: unknown): string {
  if (!doc || typeof doc !== 'object') return '';
  return block(doc as Node).replace(/\n{3,}/g, '\n\n').trim();
}

/** Trim to roughly `max` characters at a paragraph boundary. */
export function excerpt(md: string, max = 1500) {
  if (md.length <= max) return md;
  const cut = md.lastIndexOf('\n\n', max);
  return `${md.slice(0, cut > max / 2 ? cut : max).trim()}\n\n…`;
}
