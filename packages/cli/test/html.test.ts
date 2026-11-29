/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from 'vitest';
import { htmlToRichText } from '../src/lib/html-to-rich-text';
import { writeEnvFile } from '../src/lib/env';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const types = (n: { nodeType: string; content?: unknown[] }): string[] => [n.nodeType, ...((n.content ?? []) as never[]).flatMap(types)];

describe('htmlToRichText', () => {
  it('converts Salesforce Knowledge HTML, keeping tables and links', () => {
    const doc = htmlToRichText(
      '<h1>Title</h1><p>Hello <b>bold</b> <a href="/articles/Knowledge/other">see</a> and <a href="https://x.com">x</a></p><ul><li>One</li><li><p>Two</p></li></ul><table><tr><th>A</th></tr><tr><td>1</td></tr></table><img src="/servlet/rtaImage?id=1" alt="pic">',
      { resolveLink: (h) => (h.includes('Knowledge/other') ? { entryId: 'sf-other' } : { url: h }), resolveImage: () => 'asset1' },
    );
    const all = types(doc);
    for (const t of ['heading-2', 'paragraph', 'entry-hyperlink', 'hyperlink', 'unordered-list', 'list-item', 'table', 'table-header-cell', 'table-cell', 'embedded-asset-block']) {
      expect(all, t).toContain(t);
    }
    const bold = JSON.stringify(doc).includes('"marks":[{"type":"bold"}]');
    expect(bold).toBe(true);
  });
  it('never produces an empty document', () => {
    expect(htmlToRichText('').content[0].nodeType).toBe('paragraph');
  });
});

describe('writeEnvFile', () => {
  it('updates keys in place and keeps comments', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'sn-')), '.env');
    writeFileSync(file, '# hi\nA=1\nB=2\n');
    writeEnvFile(file, { B: 'two words', C: '3' });
    expect(readFileSync(file, 'utf8')).toBe('# hi\nA=1\nB="two words"\nC=3\n');
  });
});
