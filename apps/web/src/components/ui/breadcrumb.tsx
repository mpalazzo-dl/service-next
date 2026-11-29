/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 * shadcn/ui (new-york)
 */
import { ChevronRight } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export const Breadcrumb = (props: React.ComponentProps<'nav'>) => <nav aria-label="breadcrumb" data-slot="breadcrumb" {...props} />;
export const BreadcrumbList = ({ className, ...props }: React.ComponentProps<'ol'>) => (
  <ol
    data-slot="breadcrumb-list"
    className={cn('text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm break-words sm:gap-2.5', className)}
    {...props}
  />
);
export const BreadcrumbItem = ({ className, ...props }: React.ComponentProps<'li'>) => (
  <li data-slot="breadcrumb-item" className={cn('inline-flex items-center gap-1.5', className)} {...props} />
);
export const BreadcrumbPage = ({ className, ...props }: React.ComponentProps<'span'>) => (
  <span data-slot="breadcrumb-page" aria-current="page" className={cn('text-foreground font-normal', className)} {...props} />
);
export const BreadcrumbSeparator = ({ className, ...props }: React.ComponentProps<'li'>) => (
  <li data-slot="breadcrumb-separator" role="presentation" aria-hidden="true" className={cn('[&>svg]:size-3.5', className)} {...props}>
    <ChevronRight />
  </li>
);
