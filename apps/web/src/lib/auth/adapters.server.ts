/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pluggable customer identity. 'none' (default) = anonymous Knowledge Base. 'experience-cloud' = sign in with a
 * Salesforce Experience Cloud / Customer Identity account (OIDC authorization code + PKCE); the user's Contact
 * drives My Cases and their license type decides the Customer / Partner Knowledge channel.
 *
 * Add an adapter (Auth0, Okta, …): implement AuthAdapter, register it in ADAPTERS, set `auth.adapter` in
 * service-next.config.ts. It only has to produce a Session.
 */
import { createHash, randomBytes } from 'node:crypto';
import { redirect } from 'react-router';
import { getConfig } from '../config.server';
import { env } from '../env.server';
import { isSfId, sfQuery, soql } from '../salesforce/client.server';
import {
  clearFlowCookie,
  clearSessionCookie,
  flowCookie,
  readFlowCookie,
  readSession,
  type Session,
  sessionCookie,
} from './session.server';

export interface AuthAdapter {
  id: string;
  enabled: boolean;
  getSession(request: Request): Session | null;
  /** Start sign-in; returns a redirect Response. */
  login(request: Request, returnTo: string): Promise<Response>;
  /** Finish sign-in (OAuth callback). */
  callback(request: Request): Promise<Response>;
  logout(request: Request): Promise<Response>;
}

const secure = (request: Request) => new URL(request.url).protocol === 'https:';
const safeReturn = (p: string | null) => (p?.startsWith('/') && !p.startsWith('//') ? p : '/');

const none: AuthAdapter = {
  id: 'none',
  enabled: false,
  getSession: () => null,
  login: async () => redirect('/'),
  callback: async () => redirect('/'),
  logout: async () => redirect('/', { headers: { 'Set-Cookie': clearSessionCookie() } }),
};

const experienceCloud: AuthAdapter = {
  id: 'experience-cloud',
  get enabled() {
    return !!(env.salesforce.experienceCloudUrl && env.salesforce.authClientId);
  },
  getSession: readSession,

  async login(request, returnTo) {
    const base = env.salesforce.experienceCloudUrl;
    const verifier = randomBytes(32).toString('base64url');
    const state = randomBytes(16).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const url = new URL(`${base}/services/oauth2/authorize`);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: env.salesforce.authClientId,
      redirect_uri: `${new URL(request.url).origin}/auth/callback`,
      scope: 'openid profile email',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();
    return redirect(url.toString(), {
      headers: { 'Set-Cookie': flowCookie({ state, verifier, returnTo: safeReturn(returnTo) }, secure(request)) },
    });
  },

  async callback(request) {
    const url = new URL(request.url);
    const flow = readFlowCookie(request);
    if (!flow || flow.state !== url.searchParams.get('state')) throw new Response('Invalid sign-in state', { status: 400 });
    const base = env.salesforce.experienceCloudUrl;
    const tokenRes = await fetch(`${base}/services/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: url.searchParams.get('code') ?? '',
        client_id: env.salesforce.authClientId,
        ...(env.salesforce.authClientSecret && { client_secret: env.salesforce.authClientSecret }),
        redirect_uri: `${url.origin}/auth/callback`,
        code_verifier: flow.verifier,
      }),
    });
    const tokens = (await tokenRes.json()) as { access_token?: string; error_description?: string };
    if (!tokens.access_token) throw new Response(`Sign-in failed: ${tokens.error_description ?? tokenRes.status}`, { status: 401 });
    const info = (await (
      await fetch(`${base}/services/oauth2/userinfo`, { headers: { Authorization: `Bearer ${tokens.access_token}` } })
    ).json()) as { user_id: string; name: string; email?: string };

    // Resolve the Contact and license with the integration user (customers can't read their own User record).
    let contactId: string | undefined;
    let accountId: string | undefined;
    let channels = ['Public', 'Customer'];
    if (isSfId(info.user_id)) {
      const users = await sfQuery<{ ContactId: string | null; Contact: { AccountId: string | null } | null; Profile: { UserLicense: { Name: string } } }>(
        `SELECT ContactId, Contact.AccountId, Profile.UserLicense.Name FROM User WHERE Id = ${soql(info.user_id)} LIMIT 1`,
      );
      const u = users.records[0];
      contactId = u?.ContactId ?? undefined;
      accountId = u?.Contact?.AccountId ?? undefined;
      if (/partner/i.test(u?.Profile?.UserLicense?.Name ?? '')) channels = ['Public', 'Partner'];
    }
    const headers = new Headers();
    headers.append('Set-Cookie', sessionCookie({ sub: info.user_id, name: info.name, email: info.email, contactId, accountId, channels }, secure(request)));
    headers.append('Set-Cookie', clearFlowCookie());
    return redirect(safeReturn(flow.returnTo), { headers });
  },

  async logout() {
    return redirect('/', { headers: { 'Set-Cookie': clearSessionCookie() } });
  },
};

const ADAPTERS: Record<string, AuthAdapter> = { none, 'experience-cloud': experienceCloud };

export function getAuth(): AuthAdapter {
  const a = ADAPTERS[getConfig().auth.adapter] ?? none;
  return a.enabled ? a : none;
}

/** Channels for this request: the session's, or the configured public channels. */
export function channelsFor(session: Session | null) {
  return session?.channels?.length ? session.channels : getConfig().knowledge.publicChannels;
}
