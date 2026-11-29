/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  type Check,
  configurePreviews,
  configureRevalidateWebhooks,
  contentModel,
  diffContentModel,
  generateSecret,
  install,
  installSampleContent,
  installTaxonomy,
  installViews,
  type PreflightResult,
  preflight,
  pushContentModel,
} from '@service-next/setup';
import type { Command } from 'commander';
import pc from 'picocolors';
import { type ConnectOptions, connect } from '../lib/contentful';
import { envName, readEnv } from '../lib/env';

type Flags = { space?: string; env?: string; token?: string; allowMaster?: boolean };
const conn = (f: Flags, write = true): ConnectOptions => ({
  spaceId: f.space,
  environmentId: f.env,
  managementToken: f.token,
  allowMaster: f.allowMaster,
  write,
});
const target = (c: Command) =>
  c
    .option('--space <id>', 'space id (default: CONTENTFUL_SPACE_ID)')
    .option('--env <id>', 'environment id (default: CONTENTFUL_ENVIRONMENT or master)')
    .option('--token <cma>', 'management token (default: CONTENTFUL_MANAGEMENT_TOKEN)')
    .option('--allow-master', 'allow writing to the master environment');

const STATUS = { ok: pc.green('✔ ok'), warn: pc.yellow('▲ warn'), block: pc.red('✖ block') };

export function printPreflight(r: PreflightResult) {
  for (const c of r.checks as Check[]) {
    console.log(`${STATUS[c.status].padEnd(18)} ${pc.bold(c.title)}: ${c.detail}`);
    for (const i of c.items ?? []) console.log(`${' '.repeat(10)}${pc.dim(i)}`);
  }
  console.log(`\nOverall: ${STATUS[r.status]}`);
}

export function registerModels(program: Command) {
  const models = program.command('models').description('The Service Next content model');
  models
    .command('print')
    .description('Print the content model (offline)')
    .option('--json', 'raw JSON')
    .action((o) => {
      if (o.json) return console.log(JSON.stringify(contentModel, null, 2));
      for (const ct of contentModel.contentTypes) {
        console.log(`${pc.bold(ct.name)} ${pc.dim(`(${ct.id})`)}`);
        for (const f of ct.fields) {
          const type = f.type === 'Array' ? `Array<${f.items?.linkType ?? f.items?.type}>` : (f.linkType ?? f.type);
          console.log(`  ${f.id.padEnd(22)} ${type}${f.required ? pc.yellow(' *') : ''}`);
        }
      }
    });
  target(models.command('diff').description('Compare the model with a space (read-only)')).action(async (f: Flags) => {
    const diff = await diffContentModel(connect(conn(f, false)));
    for (const d of diff) {
      const color = { absent: pc.cyan, identical: pc.dim, compatible: pc.yellow, conflict: pc.red }[d.status];
      console.log(`${color(d.status.padEnd(10))} ${d.id}`);
      if (d.added.length) console.log(pc.dim(`             + ${d.added.join(', ')}`));
      for (const c of d.changed) console.log(pc.dim(`             ~ ${c.field}: ${c.issue}`));
      if (d.extra.length) console.log(pc.dim(`             = kept: ${d.extra.join(', ')}`));
      for (const c of d.conflicts) console.log(pc.red(`             ✖ ${c.field}: ${c.issue}`));
    }
  });
  target(models.command('push').description('Create/update content types and editor interfaces'))
    .option('--only <ids>', 'comma-separated content type ids')
    .option('--dry-run', 'show the diff only')
    .action(async (f: Flags & { only?: string; dryRun?: boolean }) => {
      const ctx = connect(conn(f, !f.dryRun));
      if (f.dryRun) {
        const diff = await diffContentModel(ctx);
        for (const d of diff.filter((x) => x.status !== 'identical')) console.log(`${d.status.padEnd(10)} ${d.id}`);
        return;
      }
      const res = await pushContentModel(ctx, { only: f.only?.split(',') });
      for (const [id, r] of Object.entries(res)) console.log(`${r.padEnd(10)} ${id}`);
    });
}

export function registerSpace(program: Command) {
  const space = program.command('space').description('Install Service Next into a Contentful space');
  target(space.command('preflight').description('Check a space for conflicts before installing (read-only)')).action(
    async (f: Flags) => printPreflight(await preflight(connect(conn(f, false)))),
  );
  target(space.command('install').description('Preflight, then content types → topics → Views → sample content'))
    .option('--no-topics', 'skip the topic taxonomy')
    .option('--no-views', 'skip saved Views')
    .option('--no-sample', 'skip sample content')
    .option('-y, --yes', 'accept preflight warnings')
    .action(async (f: Flags & { topics: boolean; views: boolean; sample: boolean; yes?: boolean }) => {
      const ctx = connect(conn(f));
      const pre = await preflight(ctx);
      printPreflight(pre);
      if (pre.status === 'block') process.exit(1);
      if (pre.status === 'warn' && !f.yes) {
        console.log(pc.yellow('\nRe-run with --yes to accept the warnings and install.'));
        process.exit(1);
      }
      console.log('');
      const report = await install(ctx, {
        preflightResult: pre,
        acceptWarnings: true,
        topics: f.topics,
        views: f.views,
        sampleContent: f.sample,
      });
      if (!report.ok) process.exit(1);
    });
  target(space.command('views').description('Create or update the Service Next saved Views')).action(async (f: Flags) =>
    installViews(connect(conn(f))),
  );
  target(space.command('taxonomy').description('Create the topic scheme and concepts (needs org admin)')).action(
    async (f: Flags) => installTaxonomy(connect(conn(f))),
  );
  target(space.command('seed').description('Add the Brightline Solar sample Knowledge Base'))
    .option('--overwrite', 'replace sample entries that already exist')
    .option('--no-topics', 'do not tag articles with topics')
    .action(async (f: Flags & { overwrite?: boolean; topics: boolean }) => {
      const c = await installSampleContent(connect(conn(f)), { overwrite: f.overwrite, withTopics: f.topics });
      console.log(`${c.created} created, ${c.updated} updated, ${c.skipped} skipped`);
    });
  target(space.command('previews').description('Create Live Preview environments for one or more site domains'))
    .option('--domains <list>', 'comma-separated domains', 'http://localhost:3000')
    .option('--secret <s>', `preview secret (default: ${envName('previewSecret')}, or generated)`)
    .action(async (f: Flags & { domains: string; secret?: string }) => {
      const ctx = connect({ ...conn(f), allowMaster: true }); // preview environments are space-level
      const secret = f.secret ?? readEnv('previewSecret') ?? generateSecret();
      const res = await configurePreviews(ctx, { domains: f.domains, secret });
      for (const r of res) console.log(`${r.action.padEnd(8)} ${r.origin}`);
      const hooks = await configureRevalidateWebhooks(ctx, {
        domains: f.domains,
        secret: readEnv('webhookSecret') ?? secret,
      });
      for (const h of hooks) console.log(`${h.action.padEnd(8)} webhook → ${h.origin}/resource/revalidate`);
      if (!f.secret && !readEnv('previewSecret')) console.log(`\n${envName('previewSecret')}=${secret}`);
    });
}
