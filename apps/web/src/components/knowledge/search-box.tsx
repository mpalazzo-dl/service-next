/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { Search } from 'lucide-react';
import { Form } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** GET form to /search: works without JavaScript and keeps the query in the URL. */
export function SearchBox({
  defaultValue,
  size = 'default',
  autoFocus,
  className,
  hidden,
}: {
  defaultValue?: string;
  size?: 'default' | 'lg';
  autoFocus?: boolean;
  className?: string;
  hidden?: Record<string, string[]>;
}) {
  const lg = size === 'lg';
  return (
    <Form method="get" action="/search" role="search" className={cn('relative flex w-full gap-2', className)}>
      <label htmlFor="q" className="sr-only">
        Search the help center
      </label>
      <div className="relative flex-1">
        <Search className={cn('text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2', lg ? 'size-5' : 'size-4')} />
        <Input
          id="q"
          name="q"
          type="search"
          defaultValue={defaultValue}
          placeholder="Search for answers…"
          autoComplete="off"
          // biome-ignore lint/a11y/noAutofocus: search page focuses its search box
          autoFocus={autoFocus}
          className={cn('bg-background', lg ? 'h-14 pl-11 text-base md:text-lg' : 'pl-9')}
        />
      </div>
      {Object.entries(hidden ?? {}).flatMap(([k, vs]) => vs.map((v) => <input key={k + v} type="hidden" name={k} value={v} />))}
      <Button type="submit" size={lg ? 'lg' : 'default'} className={lg ? 'h-14 px-6' : ''}>
        Search
      </Button>
    </Form>
  );
}
