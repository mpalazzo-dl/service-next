/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * `sn doctor` — check the .env, the Contentful tokens, model drift, Live Preview and the Salesforce connection.
 */
import { diffContentModel, fetchTransport } from '@service-next/setup';
import type { Command } from 'commander';
import pc from 'picocolors';
import { envName, readEnv } from '../lib/env';
import { sfConfigFromEnv, sfConnect } from '../lib/salesforce';

type Result = { ok: boolean | 'warn'; label: string; detail?: string };
const line = (r: Result) =>
  console.log(`${r.ok === true ? pc.green('✔') : r.ok === 'warn' ? pc.yellow('▲') : pc.red('✖')} ${r.label}${r.detail ? pc.dim(` — ${r.detail}`) : ''}`);

async function doctor() {
  const results: Result[] = [];
  const space = readEnv('spaceId');
  const envId = readEnv('environment') ?? 'master';
  for (const k of ['spaceId', 'deliveryToken', 'previewToken', 'previewSecret'] as const) {
    results.push({ ok: !!readEnv(k), label: envName(k), detail: readEnv(k) ? undefined : 'missing — run `pnpm create-site`' });
  }
  if (space && readEnv('deliveryToken')) {
    const r = await fetch(`https://graphql.contentful.com/content/v1/spaces/${space}/environments/${envId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${readEnv('deliveryToken')}` },
      body: JSON.stringify({ query: '{ articleCollection(limit: 1) { total } }' }),
    });
    const j = (await r.json().catch(() => ({}))) as { data?: { articleCollection?: { total: number } }; errors?: { message: string }[] };
    results.push(
      j.data?.articleCollection
        ? { ok: true, label: 'Contentful delivery', detail: `${j.data.articleCollection.total} published articles in "${envId}"` }
        : { ok: false, label: 'Contentful delivery', detail: j.errors?.[0]?.message ?? `HTTP ${r.status} (is the key scoped to "${envId}"?)` },
    );
  }
  const cma = readEnv('managementToken');
  if (space && cma) {
    try {
      const diff = await diffContentModel({ request: fetchTransport(cma), spaceId: space, environmentId: envId });
      const off = diff.filter((d) => d.status === 'absent' || d.status === 'conflict' || d.added.length || d.changed.length);
      results.push(
        off.length
          ? { ok: 'warn', label: 'Content model', detail: `${off.length} type(s) differ from the code: ${off.map((d) => d.id).join(', ')} — run \`sn models diff\`` }
          : { ok: true, label: 'Content model', detail: 'matches the code' },
      );
    } catch (e) {
      results.push({ ok: 'warn', label: 'Content model', detail: (e as Error).message });
    }
  } else results.push({ ok: 'warn', label: 'Content model', detail: `${envName('managementToken')} not set; skipped drift check` });

  const sfc = sfConfigFromEnv();
  if (!sfc) results.push({ ok: 'warn', label: 'Salesforce', detail: 'not configured (Cases, feedback, My Cases and Agentforce are off)' });
  else {
    try {
      const sf = await sfConnect(sfc);
      const obj = await sf.request<{ fields: { name: string }[] }>('GET', '/sobjects/Knowledge_Signal__c/describe').catch(() => null);
      const caseFields = await sf.request<{ fields: { name: string }[] }>('GET', '/sobjects/Case/describe');
      const hasCaseFields = ['Viewed_Articles__c', 'Deflection_Query__c'].every((f) => caseFields.fields.some((x) => x.name === f));
      results.push({ ok: true, label: 'Salesforce connection', detail: sf.instanceUrl });
      results.push({ ok: obj ? true : false, label: 'Knowledge_Signal__c', detail: obj ? undefined : 'missing — deploy salesforce/' });
      results.push({ ok: hasCaseFields || false, label: 'Case deflection fields', detail: hasCaseFields ? undefined : 'missing — deploy salesforce/' });
    } catch (e) {
      results.push({ ok: false, label: 'Salesforce connection', detail: (e as Error).message });
    }
  }
  results.push(
    process.env.SERVICE_NEXT_AGENT_API_KEY
      ? { ok: true, label: 'Agentforce grounding', detail: '/api/agent/search, /api/agent/articles/:id, /api/mcp' }
      : { ok: 'warn', label: 'Agentforce grounding', detail: 'SERVICE_NEXT_AGENT_API_KEY not set (endpoints return 503)' },
  );
  for (const r of results) line(r);
  if (results.some((r) => r.ok === false)) process.exitCode = 1;
}

export function registerDoctor(program: Command) {
  program.command('doctor').description('Check .env, Contentful, model drift and Salesforce').action(doctor);
}
