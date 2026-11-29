/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { ExternalLink } from 'lucide-react';
import { useRouteLoaderData } from 'react-router';
import { Link } from '@/components/link';
import { Separator } from '@/components/ui/separator';
import { useConfig } from '@/lib/config';
import type { MenuItem, SiteSettings } from '@/lib/contentful/types';
import { useInspector, useLive } from '@/lib/ctfl/live-preview';
import { resolveLink } from '@/lib/urls';

function FooterLink({ item }: { item: MenuItem }) {
  const link = resolveLink(item.link);
  if (!link) return null;
  return (
    <Link
      to={link.href}
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      {...(link.newTab && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {item.title}
      {link.external && <ExternalLink className="size-3" aria-label="(external)" />}
    </Link>
  );
}

export function Footer() {
  const root = useRouteLoaderData('root') as { site: SiteSettings | null };
  const site = useLive(root.site);
  const config = useConfig();
  const cf = useInspector();
  const name = site?.appName || config.site.name;
  return (
    <footer className="bg-muted/40 mt-24 border-t">
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-12">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <p className="font-semibold">{name}</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            {site?.footerNavigationCollection.items.filter(Boolean).map((m) => (
              <FooterLink key={m.sys.id} item={m} />
            ))}
          </nav>
        </div>
        <Separator />
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <p className="text-muted-foreground text-sm" {...cf(site?.sys.id, 'copyrightText')}>
            {site?.copyrightText ?? `© ${new Date().getFullYear()} ${name}`}
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2">
            {site?.privacyNavigationCollection.items.filter(Boolean).map((m) => (
              <FooterLink key={m.sys.id} item={m} />
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
