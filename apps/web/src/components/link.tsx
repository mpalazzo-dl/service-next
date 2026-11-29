/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Always import Link / NavLink from here, not from react-router (Storefront Next convention). It keeps the Live
 * Preview token on internal links so navigation inside the Contentful iframe stays in preview even when the
 * browser blocks third-party cookies. Locale prefixes will be added here when multi-locale routing lands.
 */
import * as React from 'react';
import { NavLink as RRNavLink, Link as RRLink, useRouteLoaderData } from 'react-router';

type RootData = { previewToken?: string | null };

export function useLocalizedHref() {
  const token = (useRouteLoaderData('root') as RootData | undefined)?.previewToken;
  return React.useCallback(
    (to: string) => {
      if (!token || !to.startsWith('/') || to.startsWith('//')) return to;
      const [path, hash = ''] = to.split('#');
      const sep = path.includes('?') ? '&' : '?';
      return `${path}${sep}sn_preview=${encodeURIComponent(token)}${hash ? `#${hash}` : ''}`;
    },
    [token],
  );
}

type Props = Omit<React.ComponentProps<typeof RRLink>, 'to'> & { to: string };

export function Link({ to, ...props }: Props) {
  const href = useLocalizedHref();
  if (/^(https?:)?\/\//.test(to) || to.startsWith('mailto:') || to.startsWith('tel:')) {
    const { prefetch: _p, replace: _r, state: _s, preventScrollReset: _ps, relative: _rel, viewTransition: _vt, discover: _d, reloadDocument: _rd, ...rest } = props;
    return <a href={to} {...rest} />;
  }
  return <RRLink to={href(to)} {...props} />;
}

export function NavLink({ to, ...props }: Omit<React.ComponentProps<typeof RRNavLink>, 'to'> & { to: string }) {
  const href = useLocalizedHref();
  return <RRNavLink to={href(to)} {...props} />;
}
