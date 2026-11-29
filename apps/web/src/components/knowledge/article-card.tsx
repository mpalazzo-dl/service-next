/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { BookOpen, ChevronRight, FileCode, HelpCircle, Megaphone, Wrench } from 'lucide-react';
import { Link } from '@/components/link';
import { Badge } from '@/components/ui/badge';
import { cn, formatDate } from '@/lib/utils';

const RECORD_TYPE_ICON: Record<string, typeof HelpCircle> = {
  FAQ: HelpCircle,
  'How To': BookOpen,
  News: Megaphone,
  'Technical Doc': FileCode,
  Troubleshooting: Wrench,
};

export function RecordTypeBadge({ type, className }: { type: string; className?: string }) {
  const Icon = RECORD_TYPE_ICON[type] ?? BookOpen;
  return (
    <Badge variant="accent" className={className}>
      <Icon /> {type}
    </Badge>
  );
}

export type ArticleListItem = {
  id: string;
  href: string;
  title: string;
  summary: string;
  recordType: string;
  publishDate?: string | null;
  topics: { label: string; slug: string }[];
  restricted?: boolean;
};

export function ArticleCard({ article, compact }: { article: ArticleListItem; compact?: boolean }) {
  return (
    <Link
      to={article.href}
      className={cn(
        'group hover:border-primary/40 hover:bg-accent/40 flex items-start gap-4 rounded-lg border p-4 transition-colors',
        compact && 'p-3',
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <RecordTypeBadge type={article.recordType} />
          {article.restricted && <Badge variant="outline">Restricted</Badge>}
          {!compact &&
            article.topics.slice(0, 2).map((t) => (
              <span key={t.slug} className="text-muted-foreground text-xs">
                {t.label}
              </span>
            ))}
        </div>
        <h3 className="group-hover:text-primary leading-snug font-medium">{article.title}</h3>
        {!compact && article.summary && <p className="text-muted-foreground line-clamp-2 text-sm">{article.summary}</p>}
        {!compact && article.publishDate && <p className="text-muted-foreground text-xs">{formatDate(article.publishDate)}</p>}
      </div>
      <ChevronRight className="text-muted-foreground group-hover:text-primary mt-1 size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

export function ArticleList({ articles, empty }: { articles: ArticleListItem[]; empty?: React.ReactNode }) {
  if (!articles.length)
    return <div className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">{empty ?? 'No articles found.'}</div>;
  return (
    <ul className="space-y-3">
      {articles.map((a) => (
        <li key={a.id}>
          <ArticleCard article={a} />
        </li>
      ))}
    </ul>
  );
}
