/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Live Preview for component content types (Banner, Accordions, Button, …): renders one entry on its own.
 */
import { data } from 'react-router';
import { resolveEmbeds } from '@/lib/contentful/blocks.server';
import { getEntry } from '@/lib/contentful/site.server';
import { CfBlock } from '@/lib/ctfl/components/block';
import { EmbedProvider } from '@/lib/ctfl/embeds';
import { useLive } from '@/lib/ctfl/live-preview';
import { previewHeaders } from '@/lib/preview.server';
import { requestContext } from '@/lib/request.server';
import type { Route } from './+types/_app.cf-preview.entry.$id';

export async function loader({ request, params }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  if (!ctx.preview) throw data('Preview only', { status: 404 });
  const entry = await getEntry(params.id, ctx);
  if (!entry) throw data('Entry not found (or its type has no preview component).', { status: 404 });
  const embeds = await resolveEmbeds(entry, ctx);
  return data({ entry, embeds }, { headers: previewHeaders });
}

export const meta = () => [{ title: 'Entry preview' }, { name: 'robots', content: 'noindex' }];

export default function EntryPreview({ loaderData }: Route.ComponentProps) {
  const entry = useLive(loaderData.entry);
  return (
    <EmbedProvider embeds={loaderData.embeds}>
      <div className="mx-auto max-w-5xl px-4 py-12">
        <p className="text-muted-foreground mb-6 text-xs font-medium tracking-wide uppercase">{entry.__typename}</p>
        <CfBlock entry={entry} />
      </div>
    </EmbedProvider>
  );
}
