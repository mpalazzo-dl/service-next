/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Service Next env names. Legacy ACES names (NEXT_PUBLIC_CF_*) are read as fallbacks so an existing ACES `.env`
 * works with the CLI, but `create-site` always writes the new names.
 */
export const ENV = {
  spaceId: ['CONTENTFUL_SPACE_ID', 'NEXT_PUBLIC_CF_SPACE'],
  environment: ['CONTENTFUL_ENVIRONMENT', 'NEXT_PUBLIC_CF_ENVIRONMENT'],
  deliveryToken: ['CONTENTFUL_DELIVERY_TOKEN', 'NEXT_PUBLIC_CF_ACCESS_TOKEN'],
  previewToken: ['CONTENTFUL_PREVIEW_TOKEN', 'NEXT_PUBLIC_CF_PREVIEW_ACCESS_TOKEN'],
  managementToken: ['CONTENTFUL_MANAGEMENT_TOKEN', 'NEXT_CF_MANAGEMENT_TOKEN'],
  previewSecret: ['CONTENTFUL_PREVIEW_SECRET', 'NEXT_PUBLIC_CF_PREVIEW_SECRET'],
  webhookSecret: ['CONTENTFUL_WEBHOOK_SECRET'],
  siteUrl: ['PUBLIC__app__siteUrl', 'NEXT_PUBLIC_SITE_URL'],
} as const;
export type EnvKey = keyof typeof ENV;

let loaded = false;
export function loadEnv(cwd = process.cwd()) {
  if (loaded) return;
  loaded = true;
  for (const file of ['.env.local', '.env']) {
    const p = resolve(cwd, file);
    // process.loadEnvFile never overrides variables already set, so .env.local wins over .env.
    if (existsSync(p)) process.loadEnvFile(p);
  }
}

export function readEnv(key: EnvKey): string | undefined {
  loadEnv();
  for (const name of ENV[key]) {
    const v = process.env[name];
    if (v) return v;
  }
  return undefined;
}

export const envName = (key: EnvKey) => ENV[key][0];

/** Write or update KEY=value lines in an env file, keeping comments, order and unrelated keys. */
export function writeEnvFile(path: string, values: Record<string, string | undefined>, header?: string) {
  const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n') : header ? header.split('\n') : [];
  const pending = new Map(Object.entries(values).filter(([, v]) => v !== undefined) as [string, string][]);
  const quote = (v: string) => (/[\s#"'=]/.test(v) ? JSON.stringify(v) : v);
  const out = lines.map((line) => {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=/);
    if (m && pending.has(m[1])) {
      const v = pending.get(m[1])!;
      pending.delete(m[1]);
      return `${m[1]}=${quote(v)}`;
    }
    return line;
  });
  while (out.length && out[out.length - 1] === '') out.pop();
  for (const [k, v] of pending) out.push(`${k}=${quote(v)}`);
  writeFileSync(path, `${out.join('\n')}\n`, { mode: 0o600 });
}
