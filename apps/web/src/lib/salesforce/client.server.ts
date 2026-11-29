/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-to-server Salesforce access with the OAuth 2.0 Client Credentials flow (an External Client App whose
 * "Run As" integration user owns Cases and Knowledge_Signal__c records). Ported from the hackathon client; the token
 * is cached in memory until shortly before it expires.
 */
import { env, isSalesforceConfigured } from '../env.server';

let token: { value: string; instanceUrl: string; expiresAt: number } | null = null;

export class SalesforceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

async function getToken(force = false) {
  if (!isSalesforceConfigured()) throw new SalesforceError('Salesforce is not configured (SF_DOMAIN, SF_CLIENT_ID, SF_CLIENT_SECRET).', 503);
  if (!force && token && token.expiresAt > Date.now()) return token;
  const res = await fetch(`${env.salesforce.domain}/services/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: env.salesforce.clientId,
      client_secret: env.salesforce.clientSecret,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; instance_url?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    throw new SalesforceError(`Salesforce token request failed: ${json.error_description ?? res.status}`, res.status, json);
  }
  // Client-credential tokens follow the session timeout; refresh well before the shortest common setting.
  token = { value: json.access_token, instanceUrl: json.instance_url ?? env.salesforce.domain, expiresAt: Date.now() + 50 * 60_000 };
  return token;
}

/** Call the Salesforce REST API (`path` relative to /services/data/{version}). Retries once on an expired token. */
export async function sfRequest<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const t = await getToken(attempt > 0);
    const res = await fetch(`${t.instanceUrl}/services/data/${env.salesforce.apiVersion}${path}`, {
      method,
      headers: { Authorization: `Bearer ${t.value}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401 && attempt === 0) continue;
    const text = res.status === 204 ? '' : await res.text();
    const json = text ? JSON.parse(text) : undefined;
    if (!res.ok) {
      const msg = Array.isArray(json) ? json.map((e: { message: string }) => e.message).join('; ') : res.statusText;
      throw new SalesforceError(`Salesforce ${method} ${path} → ${res.status}: ${msg}`, res.status, json);
    }
    return json as T;
  }
  throw new SalesforceError('Salesforce authentication failed.', 401);
}

/** SOQL query. Values must be escaped with `soql()`. */
export const sfQuery = <T>(q: string) =>
  sfRequest<{ totalSize: number; records: T[] }>('GET', `/query?q=${encodeURIComponent(q)}`);

/** Escape a value for a SOQL string literal. */
export const soql = (v: string) => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Salesforce ids are 15 or 18 alphanumeric characters. */
export const isSfId = (v: string | null | undefined): v is string => !!v && /^[a-zA-Z0-9]{15}([a-zA-Z0-9]{3})?$/.test(v);
