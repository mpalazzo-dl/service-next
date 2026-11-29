/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Contact support with case deflection: articles are suggested while the customer types; if one answers the
 * question a Deflection signal is recorded, otherwise a Service Cloud Case is created carrying the articles they
 * already read and what they searched for.
 */
import { CheckCircle2, Info, Lightbulb } from 'lucide-react';
import * as React from 'react';
import { data, Form, useActionData, useFetcher, useNavigation } from 'react-router';
import { ArticleCard, type ArticleListItem } from '@/components/knowledge/article-card';
import { Crumbs } from '@/components/knowledge/article-parts';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { getConfig } from '@/lib/config.server';
import { getArticlesByIds } from '@/lib/contentful/articles.server';
import { safely } from '@/lib/contentful/graphql.server';
import { env, isSalesforceConfigured } from '@/lib/env.server';
import { rateLimit, tooMany } from '@/lib/rate-limit.server';
import { requestContext } from '@/lib/request.server';
import { createCase } from '@/lib/salesforce/cases.server';
import { viewedArticleIds } from '@/lib/salesforce/deflection.server';
import { recordSignal } from '@/lib/salesforce/signals.server';
import { articlePath } from '@/lib/urls';
import type { Route } from './+types/_app.support.contact';

export async function loader({ request }: Route.LoaderArgs) {
  if (!getConfig().features.contactSupport) throw data('Not found', { status: 404 });
  const ctx = requestContext(request);
  const viewed = (await safely(() => getArticlesByIds(viewedArticleIds(request).slice(0, 5), ctx))) ?? [];
  return {
    connected: isSalesforceConfigured(),
    query: new URL(request.url).searchParams.get('q') ?? '',
    user: ctx.session ? { name: ctx.session.name, email: ctx.session.email ?? '' } : null,
    viewed: viewed.map((a) => ({ title: a.title, href: articlePath(a) })),
  };
}

type ActionResult = { ok: true; intent: 'create'; caseNumber: string } | { ok: true; intent: 'deflected' } | { ok: false; error: string; fields?: Record<string, string> };

export async function action({ request }: Route.ActionArgs): Promise<ActionResult | Response> {
  if (!rateLimit(request, 'case', 5, 10 * 60_000)) throw tooMany();
  const form = await request.formData();
  const ctx = requestContext(request);
  const intent = form.get('intent');
  if (intent === 'deflected') {
    await recordSignal({
      type: 'Deflection',
      articleId: String(form.get('articleId') ?? '').slice(0, 64),
      articleTitle: String(form.get('articleTitle') ?? '').slice(0, 255),
      query: String(form.get('query') ?? '').slice(0, 255),
      channel: ctx.channels.join(';'),
    }).catch((e) => console.error('[deflection]', e.message));
    return { ok: true, intent: 'deflected' };
  }
  // Honeypot: real users never fill this hidden field.
  if (form.get('company')) return { ok: true, intent: 'create', caseNumber: '—' };
  const fields = {
    name: String(form.get('name') ?? '').trim(),
    email: String(form.get('email') ?? '').trim(),
    subject: String(form.get('subject') ?? '').trim(),
    description: String(form.get('description') ?? '').trim(),
  };
  if (!fields.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fields.email) || fields.subject.length < 5 || fields.description.length < 10) {
    return { ok: false, error: 'Please fill in your name, a valid email, a subject and a short description.', fields };
  }
  const viewed = (await safely(() => getArticlesByIds(viewedArticleIds(request), ctx))) ?? [];
  try {
    const c = await createCase({
      ...fields,
      contactId: ctx.session?.contactId,
      viewedArticles: viewed.map((a) => `${a.title} — ${env.site.url}${articlePath(a)}`),
      deflectionQuery: String(form.get('deflectionQuery') ?? '') || undefined,
    });
    return { ok: true, intent: 'create', caseNumber: c.caseNumber };
  } catch (e) {
    console.error('[case]', (e as Error).message);
    return { ok: false, error: 'We could not submit your request right now. Please try again shortly.', fields };
  }
}

export const meta = () => [{ title: 'Contact support' }, { name: 'robots', content: 'noindex' }];

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function ContactSupport({ loaderData: d }: Route.ComponentProps) {
  const result = useActionData<typeof action>() as ActionResult | undefined;
  const nav = useNavigation();
  const [subject, setSubject] = React.useState(d.query);
  const debounced = useDebounced(subject);
  const suggest = useFetcher<{ q: string; items: ArticleListItem[] }>();
  const deflect = useFetcher<ActionResult>();
  React.useEffect(() => {
    if (debounced.trim().length >= 3) suggest.load(`/resource/suggest?q=${encodeURIComponent(debounced)}`);
  }, [debounced, suggest.load]);
  const suggestions = suggest.data?.items ?? [];
  const fields = result && !result.ok ? result.fields : undefined;

  if (result?.ok && result.intent === 'create')
    return (
      <Centered>
        <CheckCircle2 className="text-success size-12" />
        <h1 className="text-2xl font-semibold">We've got your request</h1>
        <p className="text-muted-foreground">
          Your case number is <strong className="text-foreground">{result.caseNumber}</strong>. We'll email you as soon as an agent picks it up.
        </p>
        <Button asChild variant="outline">
          <Link to="/">Back to the help center</Link>
        </Button>
      </Centered>
    );
  if (deflect.data?.ok)
    return (
      <Centered>
        <CheckCircle2 className="text-success size-12" />
        <h1 className="text-2xl font-semibold">Glad that helped!</h1>
        <Button asChild variant="outline">
          <Link to="/">Back to the help center</Link>
        </Button>
      </Centered>
    );

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10">
      <Crumbs items={[{ label: 'Help center', href: '/' }, { label: 'Contact support' }]} />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Contact support</h1>
        <p className="text-muted-foreground">Tell us what's going on. We'll suggest articles as you type — one of them might solve it right away.</p>
      </header>
      {!d.connected && (
        <div className="bg-accent text-accent-foreground flex gap-3 rounded-lg border p-4 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            Case submission isn't connected to Salesforce yet. Set <code>SF_DOMAIN</code>, <code>SF_CLIENT_ID</code> and <code>SF_CLIENT_SECRET</code> (run{' '}
            <code>pnpm create-site</code>) to create Service Cloud Cases from this form.
          </p>
        </div>
      )}
      <div className="grid gap-10 md:grid-cols-[1fr_320px]">
        <Form method="post" className="space-y-5" aria-describedby="form-error">
          <input type="hidden" name="intent" value="create" />
          <input type="hidden" name="deflectionQuery" value={suggest.data?.q ?? ''} />
          <div className="hidden" aria-hidden>
            <label>
              Company <input name="company" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Name" name="name" defaultValue={fields?.name ?? d.user?.name} autoComplete="name" required />
            <Field label="Email" name="email" type="email" defaultValue={fields?.email ?? d.user?.email} autoComplete="email" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subject">Subject</Label>
            <Input id="subject" name="subject" required minLength={5} maxLength={255} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">How can we help?</Label>
            <Textarea id="description" name="description" required minLength={10} rows={6} defaultValue={fields?.description} />
          </div>
          {result && !result.ok && (
            <p id="form-error" role="alert" className="text-destructive text-sm">
              {result.error}
            </p>
          )}
          <Button type="submit" disabled={!d.connected || nav.state === 'submitting'}>
            {nav.state === 'submitting' ? 'Submitting…' : 'Submit request'}
          </Button>
        </Form>
        <aside className="space-y-6">
          <section aria-live="polite" className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Lightbulb className="text-warning size-4" /> Suggested articles
            </h2>
            {!suggestions.length ? (
              <p className="text-muted-foreground text-sm">Start typing a subject to see related articles.</p>
            ) : (
              <ul className="space-y-2">
                {suggestions.map((a) => (
                  <li key={a.id} className="space-y-1">
                    <ArticleCard article={a} compact />
                    <deflect.Form method="post">
                      <input type="hidden" name="intent" value="deflected" />
                      <input type="hidden" name="articleId" value={a.id} />
                      <input type="hidden" name="articleTitle" value={a.title} />
                      <input type="hidden" name="query" value={suggest.data?.q ?? ''} />
                      <button type="submit" className="text-primary text-xs font-medium hover:underline">
                        This answered my question
                      </button>
                    </deflect.Form>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {!!d.viewed.length && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Articles you've read</h2>
              <p className="text-muted-foreground text-xs">We'll include these with your request so our team knows what you've tried.</p>
              <ul className="space-y-1">
                {d.viewed.map((v) => (
                  <li key={v.href}>
                    <Link to={v.href} className="text-sm hover:underline">
                      {v.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function Field({ label, name, ...props }: { label: string; name: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} {...props} />
    </div>
  );
}

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-24 text-center">{children}</div>
);
