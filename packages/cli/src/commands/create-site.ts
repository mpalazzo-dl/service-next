/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * `pnpm create-site` — guided setup for a cloned Service Next site:
 *   Contentful space + environment → install (or detect the Service Next app) → site API keys → Live Preview →
 *   optional Salesforce (Cases, signals, Agentforce, Enhanced Chat, customer login) → search provider → .env
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as p from '@clack/prompts';
import { SEARCH_PROVIDERS } from '@service-next/search';
import {
  configurePreviews,
  configureRevalidateWebhooks,
  DEFAULT_DEV_URL,
  ensureDeliveryKeys,
  fetchTransport,
  generateSecret,
  install,
  normalizeDomains,
  preflight,
  type SetupContext,
} from '@service-next/setup';
import type { Command } from 'commander';
import pc from 'picocolors';
import { consoleLogger, findAppInstallation } from '../lib/contentful';
import { readEnv, writeEnvFile } from '../lib/env';
import { sfConnect } from '../lib/salesforce';
import { printPreflight } from './space';

const cancelled = <T>(v: T | symbol): T => {
  if (p.isCancel(v)) {
    p.cancel('Setup cancelled. Nothing was written to .env.');
    process.exit(0);
  }
  return v as T;
};
const text = async (o: Parameters<typeof p.text>[0]) => cancelled(await p.text(o));
const password = async (o: Parameters<typeof p.password>[0]) => cancelled(await p.password(o));
const confirm = async (o: Parameters<typeof p.confirm>[0]) => cancelled(await p.confirm(o));
const select = async <T extends string>(o: Parameters<typeof p.select<T>>[0]) => cancelled(await p.select<T>(o));

function findSalesforceProject(cwd: string) {
  for (const dir of ['salesforce', '../salesforce', '../../salesforce']) {
    const d = resolve(cwd, dir);
    if (existsSync(resolve(d, 'sfdx-project.json'))) return d;
  }
  return null;
}

const hasSfCli = () => spawnSync('sf', ['--version'], { stdio: 'ignore' }).status === 0;

export async function createSite(opts: { cwd?: string } = {}) {
  const cwd = opts.cwd ?? process.cwd();
  const envFile = resolve(cwd, '.env');
  const values: Record<string, string | undefined> = {};
  p.intro(pc.bgCyan(pc.black(' Service Next ')) + pc.dim('  Knowledge Base on Contentful + Salesforce Service Cloud'));
  p.note(
    [
      `You'll need:`,
      `  • a Contentful space and a ${pc.bold('personal access token')} (Account → CMA tokens)`,
      `  • optionally, a Salesforce org with an External Client App (Client Credentials flow)`,
      `Everything is saved to ${pc.cyan('.env')}; re-run any time to change it.`,
    ].join('\n'),
    'Before you start',
  );

  // --- Contentful ---------------------------------------------------------------------------------------------
  const spaceId = await text({ message: 'Contentful space ID', initialValue: readEnv('spaceId') ?? '', validate: (v) => (/^\w{8,}$/.test(v ?? '') ? undefined : 'Find it under Settings → General settings') });
  const token = await password({ message: 'Contentful personal access token (CMA)', validate: (v) => (v ? undefined : 'Required') });
  const request = fetchTransport(token);
  const s = p.spinner();
  s.start('Connecting to Contentful');
  let envs: { sys: { id: string } }[];
  try {
    await request('GET', `/spaces/${spaceId}`);
    envs = (await request<{ items: { sys: { id: string } }[] }>('GET', `/spaces/${spaceId}/environments`)).items;
    s.stop('Connected to Contentful');
  } catch (e) {
    s.stop(pc.red(`Could not open space ${spaceId}: ${(e as Error).message}`));
    process.exit(1);
  }
  const NEW = '__new__';
  let environmentId = await select<string>({
    message: 'Environment to use',
    options: [
      ...envs.map((e) => ({ value: e.sys.id, label: e.sys.id, hint: e.sys.id === 'master' ? 'production — prefer a sandbox' : undefined })),
      { value: NEW, label: 'Create a new environment (copy of master)' },
    ],
    initialValue: readEnv('environment') ?? envs.find((e) => e.sys.id !== 'master')?.sys.id ?? 'master',
  });
  if (environmentId === NEW) {
    environmentId = await text({ message: 'New environment ID', initialValue: 'service-next', validate: (v) => (/^[a-z0-9-_.]{1,40}$/.test(v ?? '') ? undefined : 'Lowercase letters, numbers, - _ .') });
    s.start(`Creating environment ${environmentId}`);
    await request('PUT', `/spaces/${spaceId}/environments/${environmentId}`, { name: environmentId });
    for (let i = 0; i < 60; i++) {
      const e = await request<{ sys: { status: { sys: { id: string } } } }>('GET', `/spaces/${spaceId}/environments/${environmentId}`);
      if (e.sys.status.sys.id === 'ready') break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    s.stop(`Environment ${environmentId} ready`);
  }
  const ctx: SetupContext = { request, spaceId, environmentId };

  // --- Install (or reuse what the Contentful app did) -------------------------------------------------------
  const app = await findAppInstallation(ctx);
  if (app) {
    p.log.success(`The Service Next Contentful app is installed here${app.installedAt ? ` (${app.installedAt.slice(0, 10)})` : ''}; using its settings.`);
  } else {
    const run = await confirm({ message: 'Install the Service Next content model, Views, topics and sample content into this environment?', initialValue: true });
    if (run) {
      s.start('Checking the space');
      const pre = await preflight(ctx);
      s.stop('Checks complete');
      printPreflight(pre);
      if (pre.status === 'block') {
        p.log.error('Fix the blocking issues above (or pick another environment), then re-run.');
        process.exit(1);
      }
      if (pre.status === 'warn' && !(await confirm({ message: 'Continue despite the warnings?', initialValue: environmentId !== 'master' }))) process.exit(0);
      if (environmentId === 'master' && !(await confirm({ message: pc.yellow('This changes the master environment. Are you sure?'), initialValue: false }))) process.exit(0);
      const sample = await confirm({ message: 'Add the Brightline Solar sample Knowledge Base (~23 articles)?', initialValue: true });
      const report = await install({ ...ctx, log: consoleLogger() }, { preflightResult: pre, acceptWarnings: true, sampleContent: sample });
      if (!report.ok) process.exit(1);
    }
  }

  s.start('Creating the site API keys (delivery + preview)');
  const keys = await ensureDeliveryKeys(ctx);
  s.stop(`${keys.created ? 'Created' : 'Using'} API key "${keys.name}"`);
  Object.assign(values, {
    CONTENTFUL_SPACE_ID: spaceId,
    CONTENTFUL_ENVIRONMENT: environmentId,
    CONTENTFUL_DELIVERY_TOKEN: keys.deliveryToken,
    CONTENTFUL_PREVIEW_TOKEN: keys.previewToken,
    CONTENTFUL_MANAGEMENT_TOKEN: token,
  });

  // --- Site URL + Live Preview -------------------------------------------------------------------------------
  const siteUrl = normalizeDomains(await text({ message: 'Site URL', placeholder: DEFAULT_DEV_URL, defaultValue: DEFAULT_DEV_URL }))[0];
  values.PUBLIC__app__siteUrl = siteUrl;
  values.CONTENTFUL_PREVIEW_SECRET = app?.previewSecret ?? readEnv('previewSecret') ?? generateSecret();
  values.CONTENTFUL_WEBHOOK_SECRET = app?.webhookSecret ?? readEnv('webhookSecret') ?? generateSecret();
  if (app?.domains?.length) {
    p.log.info(`Live Preview is configured by the app for: ${app.domains.join(', ')}`);
  } else if (await confirm({ message: 'Set up Contentful Live Preview now?', initialValue: true })) {
    const input = await text({ message: 'Domains to preview on (comma separated)', placeholder: siteUrl, defaultValue: siteUrl });
    const domains = normalizeDomains(input, siteUrl);
    const res = await configurePreviews(ctx, { domains, secret: values.CONTENTFUL_PREVIEW_SECRET });
    const hooks = await configureRevalidateWebhooks(ctx, { domains, secret: values.CONTENTFUL_WEBHOOK_SECRET });
    p.log.success(`Live Preview: ${res.map((r) => r.origin).join(', ')}${hooks.length ? ` · webhooks: ${hooks.map((h) => h.origin).join(', ')}` : ''}`);
  }

  // --- Search -------------------------------------------------------------------------------------------------
  await select({
    message: 'Search provider',
    options: SEARCH_PROVIDERS.map((sp) => ({
      value: sp.id,
      label: sp.status === 'available' ? sp.label : pc.dim(`${sp.label} (coming soon)`),
      hint: sp.description,
    })),
    initialValue: 'contentful',
  }).then((choice) => {
    if (choice !== 'contentful') p.log.warn(`${choice} is coming soon; the site will use Contentful search for now.`);
  });

  // --- Salesforce ---------------------------------------------------------------------------------------------
  values.SESSION_SECRET = process.env.SESSION_SECRET ?? generateSecret(32);
  if (await confirm({ message: 'Connect Salesforce Service Cloud now? (Cases, feedback, Agentforce, chat)', initialValue: !!process.env.SF_DOMAIN })) {
    const domain = normalizeDomains(await text({ message: 'My Domain URL', placeholder: 'https://acme.my.salesforce.com', initialValue: process.env.SF_DOMAIN ?? '' }))[0];
    const clientId = await text({ message: 'External Client App consumer key', initialValue: process.env.SF_CLIENT_ID ?? '' });
    const clientSecret = await password({ message: 'External Client App consumer secret' });
    s.start('Testing the Salesforce connection');
    try {
      const sf = await sfConnect({ domain, clientId, clientSecret });
      const who = await sf.request<{ display_name?: string }>('GET', `${sf.instanceUrl}/services/oauth2/userinfo`).catch(() => ({}) as { display_name?: string });
      s.stop(`Connected to Salesforce${who.display_name ? ` as ${who.display_name}` : ''}`);
    } catch (e) {
      s.stop(pc.yellow(`Salesforce test failed: ${(e as Error).message} — saving anyway; run \`sn doctor\` after fixing.`));
    }
    Object.assign(values, { SF_DOMAIN: domain, SF_CLIENT_ID: clientId, SF_CLIENT_SECRET: clientSecret });

    // Agentforce grounding
    if (await confirm({ message: 'Enable Agentforce grounding (/api/agent/* + MCP)?', initialValue: true })) {
      values.SERVICE_NEXT_AGENT_API_KEY = process.env.SERVICE_NEXT_AGENT_API_KEY ?? generateSecret(32);
      const sfProject = findSalesforceProject(cwd);
      if (sfProject && hasSfCli() && (await confirm({ message: 'Deploy the Salesforce metadata now with the sf CLI? (Knowledge signal object, Case fields, Agentforce actions, Named Credential)', initialValue: false }))) {
        const alias = await text({ message: 'Target org alias or username (sf org login web first)', placeholder: 'my-org' });
        patchNamedCredential(sfProject, siteUrl);
        try {
          execFileSync('sf', ['project', 'deploy', 'start', '--source-dir', 'force-app', '--target-org', alias], { cwd: sfProject, stdio: 'inherit' });
          p.log.success('Deployed. Last step: put the agent key in the External Credential principal (see salesforce/README.md).');
        } catch {
          p.log.warn('Deploy failed — see the output above. You can re-run it later: cd salesforce && sf project deploy start --source-dir force-app');
        }
      } else {
        p.note(
          [
            `1. Deploy ${pc.cyan('salesforce/')}: cd salesforce && sf project deploy start --source-dir force-app -o <org>`,
            `2. Setup → Named Credentials → External Credential "Service Next": set the principal's`,
            `   ${pc.bold('x-service-next-key')} parameter to the SERVICE_NEXT_AGENT_API_KEY in .env`,
            `3. Named Credential URL: ${siteUrl}  (must be publicly reachable — use a tunnel for localhost)`,
            `4. Agent Builder: add the "Service Next Knowledge" topic to your Service Agent`,
          ].join('\n'),
          'Agentforce next steps',
        );
      }
    }

    // Enhanced Chat
    if (await confirm({ message: 'Add Salesforce Enhanced Chat (Messaging for In-App and Web)?', initialValue: false })) {
      p.log.info('From Setup → Embedded Service Deployments → your deployment → Install Code Snippet:');
      values.PUBLIC__app__chat__orgId = await text({ message: 'Org ID (00D…)' });
      values.PUBLIC__app__chat__deploymentName = await text({ message: 'Deployment API name' });
      values.PUBLIC__app__chat__siteUrl = await text({ message: 'Site URL (…my.site.com/ESW…)' });
      values.PUBLIC__app__chat__scrtUrl = await text({ message: 'SCRT2 URL (…salesforce-scrt.com)' });
    }

    // Customer login
    const adapter = await select<'none' | 'experience-cloud'>({
      message: 'Customer login (enables My Cases and Customer/Partner articles)',
      options: [
        { value: 'none', label: 'None — anonymous knowledge base' },
        { value: 'experience-cloud', label: 'Salesforce Experience Cloud', hint: 'OIDC sign-in with customer community accounts' },
      ],
      initialValue: 'none',
    });
    if (adapter === 'experience-cloud') {
      values.SF_EXPERIENCE_CLOUD_URL = normalizeDomains(await text({ message: 'Experience Cloud site URL', placeholder: 'https://acme.my.site.com/help' }))[0];
      values.SF_AUTH_CLIENT_ID = await text({ message: 'Login External Client App consumer key' });
      values.SF_AUTH_CLIENT_SECRET = await password({ message: 'Login consumer secret (blank for PKCE-only)' });
      p.log.info(`Callback URL to register on that app: ${siteUrl}/auth/callback`);
    }
    setAuthAdapter(cwd, adapter);
  }

  writeEnvFile(envFile, values, '# Service Next — generated by `pnpm create-site`. Never commit this file.');
  p.log.success(`Saved ${pc.cyan('.env')}`);
  p.outro(`Done! Start the site with ${pc.cyan('pnpm dev')} → ${siteUrl}\n   Check the setup any time with ${pc.cyan('pnpm sn doctor')}`);
}

/** Point the Named Credential at the site before deploying (it ships with a placeholder URL). */
function patchNamedCredential(sfProject: string, siteUrl: string) {
  const file = resolve(sfProject, 'force-app/main/default/namedCredentials/Service_Next.namedCredential-meta.xml');
  if (!existsSync(file)) return;
  writeFileSync(file, readFileSync(file, 'utf8').replace(/<url>[^<]*<\/url>/, `<url>${siteUrl}</url>`).replace(/(<parameterValue>)https?:\/\/[^<]*(<\/parameterValue>)/, `$1${siteUrl}$2`));
}

/** Set `auth.adapter` in service-next.config.ts. */
function setAuthAdapter(cwd: string, adapter: string) {
  const file = resolve(cwd, 'service-next.config.ts');
  if (!existsSync(file)) return;
  const src = readFileSync(file, 'utf8');
  const next = src.replace(/adapter:\s*'[^']*'/, `adapter: '${adapter}'`);
  if (next !== src) writeFileSync(file, next);
}

export function registerCreateSite(program: Command) {
  program
    .command('create-site')
    .description('Guided setup: Contentful space, content model, API keys, Live Preview, Salesforce → .env')
    .action(() => createSite());
}
