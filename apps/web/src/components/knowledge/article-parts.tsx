/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { Check, FileText, LifeBuoy, ThumbsDown, ThumbsUp } from 'lucide-react';
import * as React from 'react';
import { useFetcher } from 'react-router';
import { Link } from '@/components/link';
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useConfig } from '@/lib/config';
import { cn } from '@/lib/utils';

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        {items.map((c, i) => (
          <React.Fragment key={`${c.label}-${i}`}>
            {i > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {c.href ? (
                <Link to={c.href} className="hover:text-foreground">
                  {c.label}
                </Link>
              ) : (
                <BreadcrumbPage className="line-clamp-1">{c.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </React.Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/** "On this page" — H2/H3 anchors, highlighting the section in view. */
export function TableOfContents({ items }: { items: { id: string; text: string; level: 2 | 3 }[] }) {
  const [active, setActive] = React.useState<string>();
  React.useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, [items]);
  if (items.length < 2) return null;
  return (
    <nav aria-label="On this page" className="space-y-2 text-sm">
      <p className="font-semibold">On this page</p>
      <ul className="space-y-1.5 border-l">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              className={cn(
                '-ml-px block border-l py-0.5 pl-3 transition-colors',
                i.level === 3 && 'pl-6',
                active === i.id ? 'border-primary text-foreground' : 'text-muted-foreground hover:text-foreground border-transparent',
              )}
            >
              {i.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Thumbs up/down → the article's tally in Contentful and/or Salesforce Knowledge_Signal__c (see action.article-feedback).
 * Hidden when neither is configured; the comment box needs Salesforce.
 */
export function ArticleFeedback({ articleId, articleNumber, title }: { articleId: string; articleNumber?: string | null; title: string }) {
  const config = useConfig();
  const fetcher = useFetcher<{ ok: boolean; step: 'vote' | 'comment' }>();
  const [vote, setVote] = React.useState<'up' | 'down' | null>(null);
  if (!config.features.feedbackEnabled) return null;
  const done =
    fetcher.data?.ok && (fetcher.data.step === 'comment' || (fetcher.data.step === 'vote' && !config.features.feedbackComments));
  const send = (v: 'up' | 'down') => {
    setVote(v);
    fetcher.submit({ articleId, articleNumber: articleNumber ?? '', title, vote: v, step: 'vote' }, { method: 'post', action: '/action/article-feedback' });
  };
  return (
    <section aria-label="Article feedback" className="bg-muted/40 rounded-xl border p-5">
      {done ? (
        <p className="flex items-center gap-2 text-sm">
          <Check className="text-success size-4" /> Thanks — your feedback helps us improve this article.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-medium">Was this article helpful?</p>
            <Button variant={vote === 'up' ? 'default' : 'outline'} size="sm" onClick={() => send('up')} disabled={!!vote}>
              <ThumbsUp /> Yes
            </Button>
            <Button variant={vote === 'down' ? 'default' : 'outline'} size="sm" onClick={() => send('down')} disabled={!!vote}>
              <ThumbsDown /> No
            </Button>
          </div>
          {vote && config.features.feedbackComments && (
            <fetcher.Form method="post" action="/action/article-feedback" className="space-y-3">
              <input type="hidden" name="articleId" value={articleId} />
              <input type="hidden" name="articleNumber" value={articleNumber ?? ''} />
              <input type="hidden" name="title" value={title} />
              <input type="hidden" name="vote" value={vote} />
              <input type="hidden" name="step" value="comment" />
              <Textarea name="comment" maxLength={1000} placeholder={vote === 'down' ? 'What was missing or unclear? (optional)' : 'Anything we could add? (optional)'} />
              <Button type="submit" size="sm" variant="secondary" disabled={fetcher.state !== 'idle'}>
                Send feedback
              </Button>
            </fetcher.Form>
          )}
        </div>
      )}
    </section>
  );
}

export function StillNeedHelp({ articleId, query }: { articleId?: string; query?: string }) {
  const config = useConfig();
  if (!config.features.contactSupportEnabled) return null;
  const params = new URLSearchParams();
  if (articleId) params.set('from', articleId);
  if (query) params.set('q', query);
  const qs = params.toString();
  return (
    <section className="flex flex-col items-start gap-4 rounded-xl border p-5 sm:flex-row sm:items-center">
      <LifeBuoy className="text-primary size-8 shrink-0" />
      <div className="flex-1">
        <p className="font-medium">Still need help?</p>
        <p className="text-muted-foreground text-sm">Our support team can help with your account or a specific issue.</p>
      </div>
      <Button asChild>
        <Link to={`/support/contact${qs ? `?${qs}` : ''}`}>Contact support</Link>
      </Button>
    </section>
  );
}

export function Attachments({ items }: { items: { id: string; title: string; href: string }[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">Attachments</h2>
      <ul className="space-y-1">
        {items.map((a) => (
          <li key={a.id}>
            <a href={a.href} className="text-primary inline-flex items-center gap-2 text-sm hover:underline">
              <FileText className="size-4" /> {a.title}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
