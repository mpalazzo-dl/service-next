/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * In-memory sliding-window rate limit for public write endpoints (feedback, cases, assistant). Per instance only —
 * behind several instances put a shared limiter (e.g. your platform's firewall rules) in front as well.
 */
const hits = new Map<string, number[]>();

export function clientKey(request: Request) {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    request.headers.get('cf-connecting-ip') ||
    'local'
  );
}

/** true if allowed. `limit` requests per `windowMs` per key+bucket. */
export function rateLimit(request: Request, bucket: string, limit: number, windowMs = 60_000): boolean {
  const key = `${bucket}:${clientKey(request)}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}

export const tooMany = () => new Response('Too many requests', { status: 429, headers: { 'Retry-After': '60' } });
