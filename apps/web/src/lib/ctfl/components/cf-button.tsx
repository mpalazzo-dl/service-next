/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { ArrowRight, Download, ExternalLink } from 'lucide-react';
import * as React from 'react';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { CfButton, CfLinkText } from '../../contentful/types';
import { resolveLink } from '../../urls';
import { useEmbeds } from '../embeds';
import { useInspector } from '../live-preview';
import { CfBlock } from './block';

/** Authored ACES button styles → shadcn variants. */
const VARIANT: Record<string, 'default' | 'outline' | 'secondary' | 'ghost'> = {
  Primary: 'default',
  'Primary Outline': 'outline',
  Knockout: 'secondary',
  'Knockout Outline': 'ghost',
};

export function CfButtonView({ entry, className, size }: { entry: CfButton; className?: string; size?: 'sm' | 'default' | 'lg' }) {
  const cf = useInspector();
  const variant = VARIANT[entry.buttonStyle ?? ''] ?? 'default';
  const icon = entry.rightIcon === 'Download' ? <Download /> : entry.rightIcon === 'ArrowForward' ? <ArrowRight /> : null;
  if (entry.link?.__typename === 'Modal') return <ModalButton entry={entry} variant={variant} className={className} size={size} />;
  const link = resolveLink(entry.link);
  if (!link) return null;
  return (
    <Button asChild variant={variant} size={size} className={className} {...cf(entry.sys.id, 'title')}>
      <Link to={link.href} {...(link.newTab && { target: '_blank', rel: 'noopener noreferrer' })}>
        {entry.title}
        {icon ?? (link.external ? <ExternalLink /> : null)}
      </Link>
    </Button>
  );
}

function ModalButton({ entry, variant, className, size }: { entry: CfButton; variant: 'default' | 'outline' | 'secondary' | 'ghost'; className?: string; size?: 'sm' | 'default' | 'lg' }) {
  const [open, setOpen] = React.useState(false);
  const embeds = useEmbeds();
  const modal = embeds[entry.link?.sys.id ?? ''] as
    | { modalHeader?: string | null; modalBodyCollection?: { items: { sys: { id: string } }[] } }
    | undefined;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        {entry.title}
      </Button>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{modal?.modalHeader ?? entry.title}</DialogTitle>
        </DialogHeader>
        {modal?.modalBodyCollection?.items.map((ref) => {
          const block = embeds[ref.sys.id];
          return block ? <CfBlock key={ref.sys.id} entry={block} /> : null;
        })}
      </DialogContent>
    </Dialog>
  );
}

/** 🔶 Hyperlink. External icon comes from what the link resolves to, never from an authored flag. */
export function CfLinkTextView({ entry }: { entry: CfLinkText }) {
  const cf = useInspector();
  const link = resolveLink(entry.link);
  if (!link) return <span>{entry.title}</span>;
  return (
    <Link
      to={link.href}
      className="text-primary inline-flex items-center gap-0.5 font-medium underline-offset-4 hover:underline"
      {...(link.newTab && { target: '_blank', rel: 'noopener noreferrer' })}
      {...cf(entry.sys.id, 'title')}
    >
      {entry.title}
      {link.external && <ExternalLink className="size-3" aria-label="(external)" />}
    </Link>
  );
}
