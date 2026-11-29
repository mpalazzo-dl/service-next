/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Signed, stateless session cookie. Holds identity and the Salesforce Contact link only; no Salesforce tokens (My
 * Cases reads through the integration user, filtered by the session's ContactId).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env.server';

export type Session = {
  sub: string;
  name: string;
  email?: string;
  contactId?: string;
  accountId?: string;
  /** Knowledge channels this user may read, e.g. ["Public","Customer"]. */
  channels: string[];
  exp: number;
};

const COOKIE = 'sn_session';
const MAX_AGE = 8 * 60 * 60;

const sign = (payload: string) => createHmac('sha256', env.sessionSecret).update(payload).digest('base64url');

export function readSession(request: Request): Session | null {
  const raw = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  const want = Buffer.from(sign(payload));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Session;
    return s.exp > Date.now() / 1000 ? s : null;
  } catch {
    return null;
  }
}

export function sessionCookie(s: Omit<Session, 'exp'>, secure: boolean) {
  const payload = Buffer.from(JSON.stringify({ ...s, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString('base64url');
  return `${COOKIE}=${payload}.${sign(payload)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`;
}

export const clearSessionCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

/** Short-lived cookie for OAuth state + PKCE verifier. */
export function flowCookie(value: Record<string, string>, secure: boolean) {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  return `sn_oauth=${payload}.${sign(payload)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure ? '; Secure' : ''}`;
}
export function readFlowCookie(request: Request): Record<string, string> | null {
  const raw = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((c) => c.startsWith('sn_oauth='))
    ?.slice('sn_oauth='.length);
  const [payload, sig] = raw?.split('.') ?? [];
  if (!payload || !sig || sign(payload) !== sig) return null;
  return JSON.parse(Buffer.from(payload, 'base64url').toString());
}
export const clearFlowCookie = () => 'sn_oauth=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
