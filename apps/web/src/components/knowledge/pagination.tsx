/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocation } from 'react-router';
import { Link } from '@/components/link';
import { Button } from '@/components/ui/button';

export function Pagination({ page, pageCount }: { page: number; pageCount: number }) {
  const { pathname, search } = useLocation();
  if (pageCount <= 1) return null;
  const href = (p: number) => {
    const params = new URLSearchParams(search);
    params.delete('sn_preview');
    if (p === 1) params.delete('page');
    else params.set('page', String(p));
    const qs = params.toString();
    return `${pathname}${qs ? `?${qs}` : ''}`;
  };
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-4 pt-6">
      <Button asChild variant="outline" size="sm" className={page <= 1 ? 'pointer-events-none opacity-50' : ''}>
        <Link to={href(Math.max(1, page - 1))} aria-disabled={page <= 1}>
          <ChevronLeft /> Previous
        </Link>
      </Button>
      <span className="text-muted-foreground text-sm">
        Page {page} of {pageCount}
      </span>
      <Button asChild variant="outline" size="sm" className={page >= pageCount ? 'pointer-events-none opacity-50' : ''}>
        <Link to={href(Math.min(pageCount, page + 1))} aria-disabled={page >= pageCount}>
          Next <ChevronRight />
        </Link>
      </Button>
    </nav>
  );
}
