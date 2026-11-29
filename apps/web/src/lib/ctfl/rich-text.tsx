/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { documentToReactComponents, type Options } from '@contentful/rich-text-react-renderer';
import { BLOCKS, type Document, INLINES, MARKS, type Node } from '@contentful/rich-text-types';
import { ExternalLink } from 'lucide-react';
import type * as React from 'react';
import { Link } from '@/components/link';
import { cn, slugify } from '@/lib/utils';
import type { CfAsset, CfButton, CfLinkText, LinkTargetEntry } from '../contentful/types';
import { entryHref } from '../urls';
import { CfBlock } from './components/block';
import { CfButtonView, CfLinkTextView } from './components/cf-button';
import { useEmbeds } from './embeds';

const text = (node: Node): string =>
  'value' in node ? String((node as { value: string }).value) : ((node as { content?: Node[] }).content ?? []).map(text).join('');

/** Stable heading ids, shared by the renderer and the table of contents. */
export const headingId = (node: Node) => slugify(text(node)).slice(0, 80);

export function headings(doc: Document | null | undefined): { id: string; text: string; level: 2 | 3 }[] {
  return (doc?.content ?? [])
    .filter((n) => n.nodeType === BLOCKS.HEADING_2 || n.nodeType === BLOCKS.HEADING_3)
    .map((n) => ({ id: headingId(n), text: text(n), level: n.nodeType === BLOCKS.HEADING_2 ? 2 : 3 }));
}

const targetId = (node: Node) => (node.data as { target?: { sys?: { id?: string } } }).target?.sys?.id ?? '';

/**
 * Contentful rich text → React. Embedded entries, inline buttons and entry hyperlinks are looked up in the route's
 * EmbedMap (resolved server-side in batches), so rendering never fetches.
 */
export function CfRichText({ document, className }: { document: Document | null | undefined; className?: string }) {
  const embeds = useEmbeds();
  if (!document) return null;
  const options: Options = {
    renderMark: {
      [MARKS.CODE]: (t) => <code className="bg-muted rounded px-1 py-0.5 font-mono text-[0.9em]">{t}</code>,
    },
    renderNode: {
      [BLOCKS.HEADING_2]: (n, c) => <h2 id={headingId(n)}>{c}</h2>,
      [BLOCKS.HEADING_3]: (n, c) => <h3 id={headingId(n)}>{c}</h3>,
      [BLOCKS.TABLE]: (_n, c) => (
        <div className="not-prose my-6 overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <tbody>{c}</tbody>
          </table>
        </div>
      ),
      [BLOCKS.TABLE_ROW]: (_n, c) => <tr className="border-b last:border-0">{c}</tr>,
      [BLOCKS.TABLE_HEADER_CELL]: (_n, c) => <th className="bg-muted px-3 py-2 text-left font-medium [&>p]:m-0">{c}</th>,
      [BLOCKS.TABLE_CELL]: (_n, c) => <td className="px-3 py-2 align-top [&>p]:m-0">{c}</td>,
      [BLOCKS.EMBEDDED_ENTRY]: (n) => {
        const entry = embeds[targetId(n)];
        return entry ? (
          <div className="not-prose my-6">
            <CfBlock entry={entry} />
          </div>
        ) : null;
      },
      [BLOCKS.EMBEDDED_ASSET]: (n) => {
        const asset = embeds[targetId(n)] as (CfAsset & { __typename: string }) | undefined;
        if (!asset?.url || !asset.contentType?.startsWith('image/')) return null;
        return (
          <img
            src={`${asset.url}?w=1200&fm=webp&q=80`}
            alt={asset.description ?? asset.title ?? ''}
            width={asset.width ?? undefined}
            height={asset.height ?? undefined}
            loading="lazy"
            className="rounded-lg"
          />
        );
      },
      [INLINES.EMBEDDED_ENTRY]: (n) => {
        const entry = embeds[targetId(n)];
        if (entry?.__typename === 'Button') return <CfButtonView entry={entry as CfButton} className="not-prose mx-1" />;
        if (entry?.__typename === 'LinkText') return <CfLinkTextView entry={entry as CfLinkText} />;
        return null;
      },
      [INLINES.ENTRY_HYPERLINK]: (n, c) => {
        const href = entryHref(embeds[targetId(n)] as LinkTargetEntry | undefined);
        return href ? <Link to={href}>{c}</Link> : <>{c}</>;
      },
      [INLINES.HYPERLINK]: (n, c) => {
        const uri = (n.data as { uri: string }).uri;
        const external = /^(https?:)?\/\//.test(uri);
        return external ? (
          <a href={uri} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5">
            {c}
            <ExternalLink className="size-3" aria-label="(opens in a new tab)" />
          </a>
        ) : (
          <Link to={uri}>{c}</Link>
        );
      },
    },
  };
  return <div className={cn('prose prose-neutral dark:prose-invert max-w-none', className)}>{documentToReactComponents(document, options)}</div>;
}

export type RichTextProps = React.ComponentProps<typeof CfRichText>;
