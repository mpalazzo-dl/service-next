/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { ArrowRight, Folder } from 'lucide-react';
import { Form, useSubmit } from 'react-router';
import { Link } from '@/components/link';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { TopicView } from '@/lib/knowledge.server';

/** Landing-page topic grid: each top-level topic with its sub-topics. */
export function TopicGrid({ topics }: { topics: TopicView[] }) {
  if (!topics.length) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {topics.map((t) => (
        <div key={t.id} className="hover:border-primary/40 group flex flex-col rounded-xl border p-5 transition-colors">
          <Link to={t.href} className="flex items-center gap-3">
            <span className="bg-accent text-accent-foreground flex size-10 items-center justify-center rounded-lg">
              <Folder className="size-5" />
            </span>
            <span className="group-hover:text-primary font-semibold">{t.label}</span>
          </Link>
          {t.definition && <p className="text-muted-foreground mt-3 text-sm">{t.definition}</p>}
          {!!t.children.length && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {t.children.map((c) => (
                <li key={c.id}>
                  <Link to={c.href} className="bg-secondary hover:bg-accent rounded-full px-3 py-1 text-xs font-medium">
                    {c.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link to={t.href} className="text-primary mt-auto inline-flex items-center gap-1 pt-4 text-sm font-medium">
            Browse <ArrowRight className="size-3.5" />
          </Link>
        </div>
      ))}
    </div>
  );
}

/**
 * Filter sidebar: topics (with optional counts) and record types. A GET form that re-submits on change, so filters
 * live in the URL (`?topic=…&type=…`), are shareable and work without JavaScript (Apply button).
 */
export function Filters({
  topics,
  recordTypes,
  selectedTopics,
  selectedTypes,
  counts,
  keep,
}: {
  topics: TopicView[];
  recordTypes: string[];
  selectedTopics: string[];
  selectedTypes: string[];
  counts?: Record<string, number>;
  keep?: Record<string, string>;
}) {
  const submit = useSubmit();
  const flat = topics.flatMap((t) => [{ ...t, depth: 0 }, ...t.children.map((c) => ({ ...c, depth: 1 }))]);
  return (
    <Form method="get" onChange={(e) => submit(e.currentTarget, { preventScrollReset: true })} className="space-y-6">
      {Object.entries(keep ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {!!flat.length && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">Topics</legend>
          {flat.map((t) => {
            const n = counts?.[t.id];
            if (counts && !n && !selectedTopics.includes(t.slug)) return null;
            return (
              <div key={t.id} className={`flex items-center gap-2 ${t.depth ? 'pl-5' : ''}`}>
                <Checkbox id={`topic-${t.id}`} name="topic" value={t.slug} defaultChecked={selectedTopics.includes(t.slug)} />
                <Label htmlFor={`topic-${t.id}`} className="flex-1 font-normal">
                  {t.label}
                </Label>
                {n != null && <span className="text-muted-foreground text-xs">{n}</span>}
              </div>
            );
          })}
        </fieldset>
      )}
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">Article type</legend>
        {recordTypes.map((rt) => (
          <div key={rt} className="flex items-center gap-2">
            <Checkbox id={`type-${rt}`} name="type" value={rt} defaultChecked={selectedTypes.includes(rt)} />
            <Label htmlFor={`type-${rt}`} className="font-normal">
              {rt}
            </Label>
          </div>
        ))}
      </fieldset>
      <noscript>
        <button type="submit" className="text-primary text-sm underline">
          Apply filters
        </button>
      </noscript>
    </Form>
  );
}
