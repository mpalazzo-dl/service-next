/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * The Contentful block components (ACES content types → shadcn). Each takes its GraphQL entry and tags fields for
 * Live Preview. To restyle a block, edit it here; to replace one, change the registry in ./block.tsx.
 */
import { AlertTriangle, Info, OctagonAlert } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type {
  CfAccordions,
  CfBanner,
  CfCard,
  CfCodeEmbed,
  CfCollection,
  CfImage,
  CfInfoPanel,
  CfLockup,
  CfRichTextSection,
  CfVideoEmbed,
} from '../../contentful/types';
import { useInspector } from '../live-preview';
import { CfRichText } from '../rich-text';
import { CfButtonView } from './cf-button';

export function CfImageView({ entry, className, priority }: { entry: CfImage; className?: string; priority?: boolean }) {
  const cf = useInspector();
  const img = entry.image;
  if (!img?.url) return null;
  // Contentful Images API: right-size and serve modern formats.
  const src = (w: number) => `${img.url}?w=${w}&fm=webp&q=80`;
  return (
    <figure className={cn('space-y-2', className)} {...cf(entry.sys.id, 'image')}>
      <img
        src={src(1200)}
        srcSet={[480, 800, 1200, 1600].map((w) => `${src(w)} ${w}w`).join(', ')}
        sizes="(min-width: 1024px) 800px, 100vw"
        alt={entry.altText ?? img.description ?? ''}
        width={img.width ?? undefined}
        height={img.height ?? undefined}
        loading={priority ? 'eager' : 'lazy'}
        className="h-auto w-full rounded-lg"
      />
      {entry.footnote && <figcaption className="text-muted-foreground text-sm">{entry.footnote}</figcaption>}
    </figure>
  );
}

export function CfSectionView({ entry }: { entry: CfRichTextSection }) {
  const cf = useInspector();
  const align = entry.alignment === 'Center' ? 'text-center mx-auto' : entry.alignment === 'Right' ? 'text-right ml-auto' : '';
  return (
    <section className={cn('max-w-3xl', align)} {...cf(entry.sys.id, 'bodyCopy')}>
      <CfRichText document={entry.bodyCopy?.json} />
    </section>
  );
}

export function CfAccordionsView({ entry }: { entry: CfAccordions }) {
  const cf = useInspector();
  const items = entry.accordionsCollection?.items.filter(Boolean) ?? [];
  return (
    <Accordion
      type="multiple"
      defaultValue={entry.defaultOpen ? items.slice(0, 1).map((i) => i.sys.id) : []}
      className={cn('rounded-lg border px-4', entry.hideOnDesktop && 'lg:hidden')}
    >
      {items.map((item) => (
        <AccordionItem key={item.sys.id} value={item.sys.id}>
          <AccordionTrigger className="text-base" {...cf(item.sys.id, 'headline')}>
            {item.headline}
          </AccordionTrigger>
          <AccordionContent {...cf(item.sys.id, 'bodyCopy')}>
            <CfRichText document={item.bodyCopy?.json} className="prose-sm" />
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

const PANEL = {
  Info: { icon: Info, className: 'border-primary/30 bg-accent text-accent-foreground' },
  Warning: { icon: AlertTriangle, className: 'border-warning/50 bg-warning/10' },
  Danger: { icon: OctagonAlert, className: 'border-destructive/40 bg-destructive/10' },
} as const;

export function CfInfoPanelView({ entry }: { entry: CfInfoPanel }) {
  const cf = useInspector();
  const p = PANEL[(entry.type as keyof typeof PANEL) ?? 'Info'] ?? PANEL.Info;
  const Icon = p.icon;
  return (
    <div role="note" className={cn('flex gap-3 rounded-lg border p-4', p.className)} {...cf(entry.sys.id, 'text')}>
      <Icon className="mt-0.5 size-5 shrink-0" />
      <CfRichText document={entry.text?.json} className="prose-sm [&>*:first-child]:mt-0 [&>*:last-child]:mb-0" />
    </div>
  );
}

export function CfCardView({ entry }: { entry: CfCard }) {
  const cf = useInspector();
  return (
    <Card className="h-full overflow-hidden pt-0">
      {entry.image && <CfImageView entry={entry.image} className="[&_img]:rounded-none" />}
      <CardContent className="flex flex-1 flex-col gap-4" {...cf(entry.sys.id, 'cardBody')}>
        <CfRichText document={entry.cardBody?.json} className="prose-sm flex-1" />
        {!!entry.buttonsCollection?.items.length && (
          <div className="flex flex-wrap gap-2">
            {entry.buttonsCollection.items.filter(Boolean).map((b) => (
              <CfButtonView key={b.sys.id} entry={b} size="sm" />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const COLUMNS: Record<string, string> = {
  'Two Column': 'sm:grid-cols-2',
  'Three Column': 'sm:grid-cols-2 lg:grid-cols-3',
  'Four Column': 'sm:grid-cols-2 lg:grid-cols-4',
};

export function CfCollectionView({ entry }: { entry: CfCollection }) {
  return (
    <div className={cn('grid gap-6', COLUMNS[entry.display ?? ''] ?? COLUMNS['Three Column'])}>
      {entry.itemsCollection?.items.filter(Boolean).map((card) => (
        <CfCardView key={card.sys.id} entry={card} />
      ))}
    </div>
  );
}

const THEME: Record<string, string> = {
  'Primary Gradient': 'bg-gradient-to-br from-primary to-primary/70 text-primary-foreground [&_.prose]:text-primary-foreground [&_.prose_*]:text-inherit',
  'Blue Gray': 'bg-hero',
  White: 'bg-card border',
};

export function CfBannerView({ entry }: { entry: CfBanner }) {
  const cf = useInspector();
  const media = entry.media && <CfImageView entry={entry.media} className="w-full md:w-2/5" />;
  const center = entry.mediaAlignment === 'Center';
  return (
    <section className={cn('rounded-2xl p-8 md:p-12', THEME[entry.theme ?? ''] ?? THEME['Blue Gray'])}>
      <div className={cn('flex flex-col gap-8', !center && 'md:flex-row md:items-center', entry.mediaAlignment === 'Left' && 'md:flex-row-reverse', center && 'items-center text-center')}>
        <div className="flex-1 space-y-4">
          {entry.headline && (
            <h2 className="text-3xl font-semibold tracking-tight" {...cf(entry.sys.id, 'headline')}>
              {entry.headline}
            </h2>
          )}
          <div {...cf(entry.sys.id, 'bodyCopy')}>
            <CfRichText document={entry.bodyCopy?.json} />
          </div>
          {!!entry.buttonsCollection?.items.length && (
            <div className={cn('flex flex-wrap gap-3', center && 'justify-center')}>
              {entry.buttonsCollection.items.filter(Boolean).map((b) => (
                <CfButtonView key={b.sys.id} entry={b} />
              ))}
            </div>
          )}
        </div>
        {media}
      </div>
    </section>
  );
}

export function CfLockupView({ entry }: { entry: CfLockup }) {
  const cf = useInspector();
  const width = entry.mediaSize === 'Wide' ? 'md:w-3/5' : entry.mediaSize === 'Narrow' ? 'md:w-1/3' : 'md:w-1/2';
  return (
    <section className={cn('flex flex-col gap-8 md:items-center', entry.mediaAlignment === 'Left' ? 'md:flex-row-reverse' : 'md:flex-row')}>
      <div className="flex-1 space-y-4">
        {entry.headline && (
          <h2 className="text-2xl font-semibold tracking-tight" {...cf(entry.sys.id, 'headline')}>
            {entry.headline}
          </h2>
        )}
        {entry.subhead && (
          <p className="text-muted-foreground text-lg" {...cf(entry.sys.id, 'subhead')}>
            {entry.subhead}
          </p>
        )}
        <CfRichText document={entry.bodyCopy?.json} />
        {!!entry.buttonsCollection?.items.length && (
          <div className="flex flex-wrap gap-3">
            {entry.buttonsCollection.items.filter(Boolean).map((b) => (
              <CfButtonView key={b.sys.id} entry={b} />
            ))}
          </div>
        )}
      </div>
      <div className={cn('w-full', width)}>
        {entry.media?.__typename === 'Image' && <CfImageView entry={entry.media} />}
        {entry.media?.__typename === 'VideoEmbed' && <CfVideoView entry={entry.media} />}
      </div>
    </section>
  );
}

/** Editors paste provider embed HTML (YouTube/Vimeo/Wistia iframes); rendered as-is in a 16:9 frame. */
export function CfVideoView({ entry }: { entry: CfVideoEmbed }) {
  const cf = useInspector();
  return (
    <div
      className="aspect-video w-full overflow-hidden rounded-lg [&_iframe]:size-full"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: authored embed code from the CMS
      dangerouslySetInnerHTML={{ __html: entry.embedCode }}
      {...cf(entry.sys.id, 'embedCode')}
    />
  );
}

export function CfCodeView({ entry }: { entry: CfCodeEmbed }) {
  const cf = useInspector();
  return (
    <pre className="bg-muted overflow-x-auto rounded-lg p-4 text-sm" {...cf(entry.sys.id, 'code')}>
      <code>{entry.code}</code>
    </pre>
  );
}
