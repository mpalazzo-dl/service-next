/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Contentful Live Preview entry point (the URL the installer registers in each preview environment):
 *   /resource/cf-preview?secret=…&path=/articles/{slug}&locale={locale}
 */
import { redirect } from 'react-router';
import { checkPreviewSecret, createPreviewToken, PREVIEW_PARAM, previewCookie, safePath } from '@/lib/preview.server';
import type { Route } from './+types/resource.cf-preview';

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  if (!checkPreviewSecret(url.searchParams.get('secret'))) {
    return new Response('Invalid preview secret. Check CONTENTFUL_PREVIEW_SECRET matches the Live Preview URL.', { status: 401 });
  }
  const token = createPreviewToken();
  const path = safePath(url.searchParams.get('path'));
  const sep = path.includes('?') ? '&' : '?';
  const secure = url.protocol === 'https:' || url.hostname === 'localhost';
  return redirect(`${path}${sep}${PREVIEW_PARAM}=${encodeURIComponent(token)}`, {
    headers: { 'Set-Cookie': previewCookie(token, secure), 'Cache-Control': 'no-store' },
  });
}
