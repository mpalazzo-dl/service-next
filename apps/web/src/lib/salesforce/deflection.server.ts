/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Case deflection. The site remembers the last articles a visitor read (a first-party cookie of entry ids, no
 * personal data); when they still open a case, those articles travel with it (`Viewed_Articles__c`) so agents see
 * what the customer already tried and content teams see which articles failed to deflect.
 */
const COOKIE = 'sn_viewed';
const MAX = 10;

export function viewedArticleIds(request: Request): string[] {
  const raw = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return raw ? decodeURIComponent(raw).split(',').filter((id) => /^[\w.-]{1,64}$/.test(id)) : [];
}

export function viewedArticlesCookie(request: Request, articleId: string) {
  const ids = [articleId, ...viewedArticleIds(request).filter((id) => id !== articleId)].slice(0, MAX);
  const secure = new URL(request.url).protocol === 'https:';
  return `${COOKIE}=${encodeURIComponent(ids.join(','))}; Path=/; Max-Age=${60 * 60 * 24}; SameSite=Lax${secure ? '; Secure' : ''}`;
}
