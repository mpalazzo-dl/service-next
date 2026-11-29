/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { ALL_FRAGMENTS, ARTICLE_CARD, METADATA } from './fragments';

/** fragment name → its full definition text. */
const DEFINITIONS = (() => {
  const src = [ALL_FRAGMENTS, ARTICLE_CARD, METADATA].join('\n');
  const map = new Map<string, string>();
  const re = /fragment\s+(\w+)\s+on\s+\w+\s*\{/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    // Find the matching closing brace for this fragment body.
    let depth = 0;
    let i = m.index + m[0].length - 1;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) break;
    }
    map.set(m[1], src.slice(m.index, i + 1));
  }
  return map;
})();

const spreads = (text: string) => [...text.matchAll(/\.\.\.\s*(\w+)/g)].map((m) => m[1]).filter((n) => n !== 'on');

/**
 * Append exactly the fragments `query` uses (transitively). GraphQL rejects documents with unused fragments, so the
 * fragment library can't simply be concatenated.
 */
export function gql(query: string): string {
  const needed = new Set<string>();
  const visit = (text: string) => {
    for (const name of spreads(text)) {
      if (needed.has(name) || !DEFINITIONS.has(name)) continue;
      needed.add(name);
      visit(DEFINITIONS.get(name)!);
    }
  };
  visit(query);
  return [query, ...[...needed].map((n) => DEFINITIONS.get(n)!)].join('\n');
}
