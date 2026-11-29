/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteLoaderData } from 'react-router';
import type { Route } from './+types/root';
import { Link } from './components/link';
import { Button } from './components/ui/button';
import { getPublicConfig } from './lib/config.server';
import { safely } from './lib/contentful/graphql.server';
import { getSiteSettings } from './lib/contentful/site.server';
import { LivePreview } from './lib/ctfl/live-preview';
import { requestContext } from './lib/request.server';
import './theme/index.css';

export const links: Route.LinksFunction = () => [
  { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
  { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' },
  { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap' },
  { rel: 'preconnect', href: 'https://images.ctfassets.net' },
];

export async function loader({ request }: Route.LoaderArgs) {
  const ctx = requestContext(request);
  const config = getPublicConfig();
  // undefined = Contentful unavailable; the shell still renders with the config fallback name.
  const site = await safely(() => getSiteSettings(config.site.appId, ctx));
  return {
    config,
    site: site ?? null,
    preview: ctx.preview,
    previewToken: ctx.previewToken,
    user: ctx.session ? { name: ctx.session.name, email: ctx.session.email ?? null } : null,
  };
}

/** Preview responses must never be cached; also re-run when the preview token changes. */
export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>('root');
  return (
    <html lang={data?.config.site.defaultLocale ?? 'en'}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {data?.preview && <meta name="robots" content="noindex" />}
        <Meta />
        <Links />
      </head>
      <body className="min-h-dvh">
        <LivePreview enabled={!!data?.preview} locale={data?.config.site.defaultLocale ?? 'en-US'}>
          {children}
        </LivePreview>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const message = notFound
    ? "We couldn't find that page. It may have moved, or you may need to sign in to see it."
    : isRouteErrorResponse(error)
      ? error.statusText || 'Something went wrong.'
      : 'Something went wrong. Please try again.';
  if (!notFound && import.meta.env.DEV) console.error(error);
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-6 px-4 text-center">
      <p className="text-primary text-sm font-semibold">{notFound ? '404' : 'Error'}</p>
      <h1 className="text-3xl font-semibold tracking-tight">{notFound ? 'Page not found' : 'Something went wrong'}</h1>
      <p className="text-muted-foreground">{message}</p>
      <div className="flex gap-3">
        <Button asChild>
          <Link to="/">Back to the help center</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/search">Search articles</Link>
        </Button>
      </div>
    </main>
  );
}
