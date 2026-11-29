#!/usr/bin/env -S npx tsx
/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 *   npx create-service-next my-kb
 *
 * Downloads the site template (apps/web) and the Salesforce metadata (salesforce/) from the Service Next repo,
 * installs dependencies and runs the guided `create-site` setup.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as p from '@clack/prompts';
import { downloadTemplate } from 'giget';
import pc from 'picocolors';
import { createSite } from '../commands/create-site';

/** Override with SERVICE_NEXT_REPO=github:you/your-fork#branch */
const REPO = process.env.SERVICE_NEXT_REPO ?? 'github:mpalazzo-dl/service-next#main';

async function main() {
  p.intro(pc.bgCyan(pc.black(' create-service-next ')));
  const name =
    process.argv[2] ??
    ((await p.text({ message: 'Project folder', initialValue: 'my-knowledge-base' })) as string);
  if (p.isCancel(name)) process.exit(0);
  const dir = resolve(process.cwd(), name);
  if (existsSync(dir)) {
    p.cancel(`${name} already exists.`);
    process.exit(1);
  }
  const s = p.spinner();
  s.start(`Downloading Service Next from ${REPO}`);
  await downloadTemplate(`${REPO.replace(/#.*/, '')}/apps/web${REPO.includes('#') ? REPO.slice(REPO.indexOf('#')) : ''}`, { dir });
  await downloadTemplate(`${REPO.replace(/#.*/, '')}/salesforce${REPO.includes('#') ? REPO.slice(REPO.indexOf('#')) : ''}`, { dir: resolve(dir, 'salesforce') });
  s.stop('Downloaded');

  // Outside the monorepo, workspace packages come from npm.
  const pkgFile = resolve(dir, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
  pkg.name = name.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  for (const deps of [pkg.dependencies, pkg.devDependencies]) {
    for (const [k, v] of Object.entries(deps ?? {})) if (String(v).startsWith('workspace:')) deps[k] = '^0.1.0';
  }
  writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);

  s.start('Installing dependencies');
  const pm = process.env.npm_config_user_agent?.split('/')[0] ?? 'npm';
  execSync(`${pm} install`, { cwd: dir, stdio: 'ignore' });
  s.stop('Dependencies installed');
  process.chdir(dir);
  await createSite({ cwd: dir });
  console.log(`\n  cd ${name} && ${pm} run dev\n`);
}

main().catch((e) => {
  console.error(pc.red(e.message));
  process.exit(1);
});
