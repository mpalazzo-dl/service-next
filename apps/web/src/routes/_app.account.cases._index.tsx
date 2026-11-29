/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { data, redirect } from 'react-router';
import { Crumbs } from '@/components/knowledge/article-parts';
import { Link } from '@/components/link';
import { StatusBadge } from '@/components/support/status-badge';
import { Button } from '@/components/ui/button';
import { getPublicConfig } from '@/lib/config.server';
import { requestContext } from '@/lib/request.server';
import { listCases } from '@/lib/salesforce/cases.server';
import { formatDate } from '@/lib/utils';
import type { Route } from './+types/_app.account.cases._index';

export async function loader({ request }: Route.LoaderArgs) {
  if (!getPublicConfig().features.myCasesEnabled) throw data('Not found', { status: 404 });
  const { session } = requestContext(request);
  if (!session) throw redirect(`/auth/login?returnTo=${encodeURIComponent('/account/cases')}`);
  const cases = session.contactId ? await listCases(session.contactId) : [];
  return data({ cases, name: session.name }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export const meta = () => [{ title: 'My cases' }, { name: 'robots', content: 'noindex' }];

export default function MyCases({ loaderData: d }: Route.ComponentProps) {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10">
      <Crumbs items={[{ label: 'Help center', href: '/' }, { label: 'My cases' }]} />
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">My cases</h1>
          <p className="text-muted-foreground text-sm">Signed in as {d.name}</p>
        </div>
        <Button asChild>
          <Link to="/support/contact">New request</Link>
        </Button>
      </div>
      {!d.cases.length ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">You don't have any cases yet.</p>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left">
              <tr>
                <th className="px-4 py-2 font-medium">Case</th>
                <th className="px-4 py-2 font-medium">Subject</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="hidden px-4 py-2 font-medium sm:table-cell">Updated</th>
              </tr>
            </thead>
            <tbody>
              {d.cases.map((c) => (
                <tr key={c.Id} className="hover:bg-accent/40 border-t">
                  <td className="px-4 py-3 font-mono">
                    <Link to={`/account/cases/${c.Id}`} className="text-primary hover:underline">
                      {c.CaseNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{c.Subject}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.Status} />
                  </td>
                  <td className="text-muted-foreground hidden px-4 py-3 sm:table-cell">{formatDate(c.LastModifiedDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
