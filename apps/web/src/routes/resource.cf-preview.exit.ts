/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { redirect } from 'react-router';
import { clearPreviewCookie } from '@/lib/preview.server';

export function loader() {
  return redirect('/', { headers: { 'Set-Cookie': clearPreviewCookie(), 'Cache-Control': 'no-store' } });
}
