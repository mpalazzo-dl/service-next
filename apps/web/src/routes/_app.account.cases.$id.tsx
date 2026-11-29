/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { data, redirect, useFetcher } from 'react-router';
import { Crumbs } from '@/components/knowledge/article-parts';
import { StatusBadge } from '@/components/support/status-badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { getPublicConfig } from '@/lib/config.server';
import { rateLimit, tooMany } from '@/lib/rate-limit.server';
import { requestContext } from '@/lib/request.server';
import { addCaseComment, getCase } from '@/lib/salesforce/cases.server';
import { formatDate } from '@/lib/utils';
import type { Route } from './+types/_app.account.cases.$id';

export async function loader({ request, params }: Route.LoaderArgs) {
  if (!getPublicConfig().features.myCasesEnabled) throw data('Not found', { status: 404 });
  const { session } = requestContext(request);
  if (!session) throw redirect(`/auth/login?returnTo=${encodeURIComponent(`/account/cases/${params.id}`)}`);
  const c = session.contactId ? await getCase(session.contactId, params.id) : null;
  if (!c) throw data('Not found', { status: 404 });
  return data({ c }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function action({ request, params }: Route.ActionArgs) {
  if (!rateLimit(request, 'comment', 10)) throw tooMany();
  const { session } = requestContext(request);
  if (!session?.contactId) throw data('Unauthorized', { status: 401 });
  const body = String((await request.formData()).get('body') ?? '').trim();
  if (!body) return { ok: false };
  await addCaseComment(session.contactId, params.id, body);
  return { ok: true };
}

export const meta: Route.MetaFunction = ({ data }) => [{ title: data ? `Case ${data.c.CaseNumber}` : 'Case' }, { name: 'robots', content: 'noindex' }];

export default function CaseDetail({ loaderData: { c } }: Route.ComponentProps) {
  const fetcher = useFetcher<{ ok: boolean }>();
  const comments = c.CaseComments?.records ?? [];
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <Crumbs items={[{ label: 'Help center', href: '/' }, { label: 'My cases', href: '/account/cases' }, { label: c.CaseNumber }]} />
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground font-mono text-sm">{c.CaseNumber}</span>
          <StatusBadge status={c.Status} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{c.Subject}</h1>
        <p className="text-muted-foreground text-xs">Opened {formatDate(c.CreatedDate)} · Updated {formatDate(c.LastModifiedDate)}</p>
      </header>
      {c.Description && <p className="bg-muted/40 rounded-lg border p-4 text-sm whitespace-pre-wrap">{c.Description}</p>}
      <section className="space-y-4">
        <h2 className="font-semibold">Conversation</h2>
        {!comments.length && <p className="text-muted-foreground text-sm">No replies yet.</p>}
        <ol className="space-y-3">
          {comments.map((m) => (
            <li key={m.Id} className="rounded-lg border p-4">
              <p className="text-muted-foreground mb-1 text-xs">
                {m.CreatedBy.Name} · {formatDate(m.CreatedDate)}
              </p>
              <p className="text-sm whitespace-pre-wrap">{m.CommentBody}</p>
            </li>
          ))}
        </ol>
        {!c.IsClosed && (
          <fetcher.Form method="post" className="space-y-3" key={comments.length}>
            <Textarea name="body" required maxLength={4000} placeholder="Add a reply…" />
            <Button type="submit" size="sm" disabled={fetcher.state !== 'idle'}>
              {fetcher.state !== 'idle' ? 'Sending…' : 'Send reply'}
            </Button>
          </fetcher.Form>
        )}
      </section>
    </div>
  );
}
