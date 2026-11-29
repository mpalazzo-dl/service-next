/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { Badge } from '@/components/ui/badge';

export function StatusBadge({ status }: { status: string }) {
  const closed = /closed|resolved/i.test(status);
  return <Badge variant={closed ? 'secondary' : 'accent'}>{status}</Badge>;
}
