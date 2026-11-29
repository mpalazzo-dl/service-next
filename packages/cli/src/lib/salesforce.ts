/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Salesforce REST for the CLI (client credentials, the same External Client App the site uses).
 */
export type SfConfig = { domain: string; clientId: string; clientSecret: string; apiVersion?: string };

export type SfClient = {
  instanceUrl: string;
  token: string;
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
  query<T>(soql: string): Promise<T[]>;
  /** Fetch a binary from the org (e.g. rich text images behind the rtaImage servlet). */
  download(url: string): Promise<{ data: ArrayBuffer; contentType: string }>;
};

export function sfConfigFromEnv(): SfConfig | null {
  const domain = process.env.SF_DOMAIN?.replace(/\/$/, '');
  const clientId = process.env.SF_CLIENT_ID;
  const clientSecret = process.env.SF_CLIENT_SECRET;
  return domain && clientId && clientSecret ? { domain, clientId, clientSecret, apiVersion: process.env.SF_API_VERSION } : null;
}

export async function sfConnect(c: SfConfig): Promise<SfClient> {
  const res = await fetch(`${c.domain}/services/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.clientId, client_secret: c.clientSecret }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; instance_url?: string; error_description?: string; error?: string };
  if (!json.access_token) {
    throw new Error(`Salesforce login failed: ${json.error_description ?? json.error ?? res.status}. Check the External Client App has the Client Credentials flow enabled with a Run As user.`);
  }
  const instanceUrl = json.instance_url ?? c.domain;
  const token = json.access_token;
  const version = c.apiVersion ?? 'v62.0';
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = path.startsWith('http') ? path : `${instanceUrl}/services/data/${version}${path}`;
    const r = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = r.status === 204 ? '' : await r.text();
    const data = text ? JSON.parse(text) : undefined;
    if (!r.ok) {
      const msg = Array.isArray(data) ? data.map((e: { message: string }) => e.message).join('; ') : r.statusText;
      throw Object.assign(new Error(`Salesforce ${method} ${path} → ${r.status}: ${msg}`), { status: r.status, details: data });
    }
    return data as T;
  }
  async function query<T>(soql: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | undefined = `/query?q=${encodeURIComponent(soql.replace(/\s+/g, ' '))}`;
    while (next) {
      const page: { records: T[]; nextRecordsUrl?: string; done: boolean } = await request('GET', next);
      out.push(...page.records);
      next = page.done ? undefined : page.nextRecordsUrl?.replace(/^\/services\/data\/v[\d.]+/, '');
    }
    return out;
  }
  async function download(url: string) {
    const abs = url.startsWith('http') ? url : `${instanceUrl}${url.startsWith('/') ? '' : '/'}${url.replace(/&amp;/g, '&')}`;
    const r = await fetch(abs, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`download ${abs} → ${r.status}`);
    return { data: await r.arrayBuffer(), contentType: r.headers.get('content-type') ?? 'application/octet-stream' };
  }
  return { instanceUrl, token, request, query, download };
}

export const soql = (v: string) => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
