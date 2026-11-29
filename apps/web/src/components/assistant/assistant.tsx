/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { MessageCircle, Send, Sparkles, X } from 'lucide-react';
import * as React from 'react';
import { useFetcher } from 'react-router';
import { ArticleCard, type ArticleListItem } from '@/components/knowledge/article-card';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useConfig } from '@/lib/config';
import { cn } from '@/lib/utils';

type Turn = { role: 'user' | 'assistant'; text: string; articles?: ArticleListItem[] };

/** Floating retrieval-only assistant. Replaced by Salesforce Enhanced Chat when configured. */
export function Assistant() {
  const config = useConfig();
  const [open, setOpen] = React.useState(false);
  const [turns, setTurns] = React.useState<Turn[]>([
    { role: 'assistant', text: 'Hi! Ask a question and I’ll find the right help article.' },
  ]);
  const fetcher = useFetcher<{ reply: string; articles: ArticleListItem[] }>();
  const scroller = React.useRef<HTMLDivElement>(null);
  const handled = React.useRef<unknown>(null);

  React.useEffect(() => {
    if (fetcher.data && fetcher.data !== handled.current) {
      handled.current = fetcher.data;
      setTurns((t) => [...t, { role: 'assistant', text: fetcher.data!.reply, articles: fetcher.data!.articles }]);
    }
  }, [fetcher.data]);
  React.useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [turns, fetcher.state]);

  const send = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem('message') as HTMLInputElement;
    const text = input.value.trim();
    if (!text) return;
    setTurns((t) => [...t, { role: 'user', text }]);
    fetcher.submit({ message: text }, { method: 'post', action: '/action/assistant' });
    input.value = '';
  };

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-3">
      {open && (
        <div role="dialog" aria-label="Help assistant" className="bg-background flex h-[32rem] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border shadow-xl">
          <div className="bg-primary text-primary-foreground flex items-center gap-2 px-4 py-3">
            <Sparkles className="size-4" />
            <p className="flex-1 text-sm font-semibold">Help assistant</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant">
              <X className="size-4" />
            </button>
          </div>
          <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {turns.map((t, i) => (
              <div key={`${t.role}-${i}`} className={cn('space-y-2', t.role === 'user' && 'flex justify-end')}>
                <p className={cn('max-w-[85%] rounded-lg px-3 py-2 text-sm', t.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{t.text}</p>
                {t.articles?.map((a) => (
                  <ArticleCard key={a.id} article={a} compact />
                ))}
                {t.role === 'assistant' && t.articles && !t.articles.length && config.features.contactSupportEnabled && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/support/contact">Contact support</Link>
                  </Button>
                )}
              </div>
            ))}
            {fetcher.state !== 'idle' && <p className="text-muted-foreground text-sm">Searching…</p>}
          </div>
          <form onSubmit={send} className="flex gap-2 border-t p-3">
            <Input name="message" placeholder="Type your question…" autoComplete="off" aria-label="Your question" />
            <Button type="submit" size="icon" aria-label="Send" disabled={fetcher.state !== 'idle'}>
              <Send />
            </Button>
          </form>
        </div>
      )}
      <Button size="lg" className="rounded-full shadow-lg" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? <X /> : <MessageCircle />} {open ? 'Close' : 'Ask a question'}
      </Button>
    </div>
  );
}
