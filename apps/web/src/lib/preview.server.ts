/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Contentful Live Preview sessions (pattern from storefront-next-contentful).
 *
 * The Live Preview URL hits /resource/cf-preview?secret=…&path=…. That route checks the shared secret, then sets a
 * signed cookie AND appends a signed `sn_preview` token to the redirect: the Contentful web app frames the site
 * cross-site, where browsers may drop third-party cookies, so links inside preview carry the token instead.
 * Preview responses are never cached and are marked noindex.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from './env.server';

export const PREVIEW_PARAM = 'sn_preview';
const COOKIE = 'sn_preview';
const TTL_S = 8 * 60 * 60;

const sign = (exp: number) => createHmac('sha256', env.sessionSecret).update(`preview:${exp}`).digest('base64url');

export function createPreviewToken(now = Date.now()) {
  const exp = Math.floor(now / 1000) + TTL_S;
  return `${exp}.${sign(exp)}`;
}

export function verifyPreviewToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!exp || !sig || exp < Date.now() / 1000) return false;
  const want = Buffer.from(sign(exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function checkPreviewSecret(secret: string | null): boolean {
  const expected = env.contentful.previewSecret;
  if (!expected || !secret) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const readCookie = (request: Request, name: string) =>
  request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** The preview token for this request, if preview is on (cookie or `sn_preview` param). */
export function getPreviewToken(request: Request): string | null {
  const fromParam = new URL(request.url).searchParams.get(PREVIEW_PARAM);
  if (verifyPreviewToken(fromParam)) return fromParam;
  const fromCookie = readCookie(request, COOKIE);
  return verifyPreviewToken(fromCookie) ? (fromCookie ?? null) : null;
}

export const isPreview = (request: Request) => !!getPreviewToken(request);

export function previewCookie(token: string, secure: boolean) {
  // SameSite=None so the cookie is sent inside the Contentful iframe; that requires Secure (localhost counts as secure).
  return `${COOKIE}=${token}; Path=/; HttpOnly; Max-Age=${TTL_S}; SameSite=None${secure ? '; Secure' : ''}`;
}
export const clearPreviewCookie = () => `${COOKIE}=; Path=/; HttpOnly; Max-Age=0; SameSite=None; Secure`;

/** Only same-site relative paths may be redirected to (no open redirects). */
export function safePath(path: string | null): string {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return '/';
  return path;
}

/** Headers for responses rendered in preview. */
export const previewHeaders = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
