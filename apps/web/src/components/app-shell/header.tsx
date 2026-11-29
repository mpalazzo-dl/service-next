/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { ChevronDown, ExternalLink, LogIn, Menu, Search, User } from 'lucide-react';
import { Form, useRouteLoaderData } from 'react-router';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useConfig } from '@/lib/config';
import type { CfButton, MenuItem, NavItem, SiteSettings } from '@/lib/contentful/types';
import { CfButtonView } from '@/lib/ctfl/components/cf-button';
import { useInspector, useLive } from '@/lib/ctfl/live-preview';
import { resolveLink } from '@/lib/urls';

type RootData = { site: SiteSettings | null; user: { name: string } | null };

function MenuLink({ item, className }: { item: MenuItem; className?: string }) {
  const cf = useInspector();
  const link = resolveLink(item.link);
  if (!link) return null;
  return (
    <Link
      to={link.href}
      className={className}
      {...(link.newTab && { target: '_blank', rel: 'noopener noreferrer' })}
      {...cf(item.sys.id, 'title')}
    >
      {item.title}
      {link.external && <ExternalLink className="ml-1 inline size-3" aria-label="(external)" />}
    </Link>
  );
}

const navLink = 'text-muted-foreground hover:text-foreground text-sm font-medium transition-colors';

function DesktopNavItem({ item }: { item: NavItem }) {
  if (item.__typename === 'MenuItem') return <MenuLink item={item} className={navLink} />;
  if (item.__typename === 'Button') return <CfButtonView entry={item as CfButton} size="sm" />;
  // 🌐 Dropdown Menu: CSS-only disclosure (works without JS, keyboard accessible via focus-within).
  return (
    <div className="group relative">
      <button type="button" className={`${navLink} inline-flex items-center gap-1`}>
        {item.title} <ChevronDown className="size-3.5" />
      </button>
      <div className="bg-popover invisible absolute top-full left-0 z-50 mt-2 min-w-48 rounded-md border p-1 opacity-0 shadow-md transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        {item.menuItemsCollection.items.filter(Boolean).map((m) => (
          <MenuLink key={m.sys.id} item={m} className="hover:bg-accent block rounded-sm px-3 py-2 text-sm" />
        ))}
      </div>
    </div>
  );
}

export function Header() {
  const root = useRouteLoaderData('root') as RootData;
  const site = useLive(root.site);
  const config = useConfig();
  const cf = useInspector();
  const name = site?.appName || config.site.name;
  const logo = site?.fullColorLogo?.image?.url;
  const main = site?.mainNavigationCollection.items.filter(Boolean) ?? [];
  const secondary = site?.secondaryNavigationCollection.items.filter(Boolean) ?? [];
  return (
    <header className="bg-background/90 supports-[backdrop-filter]:bg-background/70 sticky top-0 z-40 border-b backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold" {...cf(site?.sys.id, 'appName')}>
          {logo ? <img src={`${logo}?h=64&fm=webp`} alt={name} className="h-8 w-auto" /> : <span className="text-lg tracking-tight">{name}</span>}
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
          {main.map((item) => (
            <DesktopNavItem key={item.sys.id} item={item} />
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {config.features.search && (
            <Button asChild variant="ghost" size="icon" aria-label="Search">
              <Link to="/search">
                <Search />
              </Link>
            </Button>
          )}
          <div className="hidden items-center gap-2 md:flex">
            {secondary.map((item) => (
              <DesktopNavItem key={item.sys.id} item={item} />
            ))}
            <AccountMenu user={root.user} />
          </div>
          <MobileNav main={main} secondary={secondary} title={name} user={root.user} />
        </div>
      </div>
    </header>
  );
}

function AccountMenu({ user }: { user: { name: string } | null }) {
  const config = useConfig();
  if (!config.features.myCasesEnabled) return null;
  if (!user)
    return (
      <Button asChild variant="ghost" size="sm">
        <Link to="/auth/login">
          <LogIn /> Sign in
        </Link>
      </Button>
    );
  return (
    <div className="flex items-center gap-1">
      <Button asChild variant="ghost" size="sm">
        <Link to="/account/cases">
          <User /> My cases
        </Link>
      </Button>
      <Form method="post" action="/auth/logout">
        <Button variant="ghost" size="sm" type="submit">
          Sign out
        </Button>
      </Form>
    </div>
  );
}

function MobileNav({ main, secondary, title, user }: { main: NavItem[]; secondary: NavItem[]; title: string; user: { name: string } | null }) {
  const item = 'hover:bg-accent block rounded-md px-3 py-2 text-base font-medium';
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
          <Menu />
        </Button>
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <nav aria-label="Mobile" className="flex flex-col gap-1 px-2">
          {[...main, ...secondary].map((n) =>
            n.__typename === 'DropdownMenu' ? (
              <div key={n.sys.id} className="py-1">
                <p className="text-muted-foreground px-3 py-1 text-xs font-semibold tracking-wide uppercase">{n.title}</p>
                {n.menuItemsCollection.items.filter(Boolean).map((m) => (
                  <MenuLink key={m.sys.id} item={m} className={item} />
                ))}
              </div>
            ) : n.__typename === 'MenuItem' ? (
              <MenuLink key={n.sys.id} item={n} className={item} />
            ) : (
              <div key={n.sys.id} className="px-3 py-2">
                <CfButtonView entry={n as CfButton} className="w-full" />
              </div>
            ),
          )}
          {user && (
            <Link to="/account/cases" className={item}>
              My cases
            </Link>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
