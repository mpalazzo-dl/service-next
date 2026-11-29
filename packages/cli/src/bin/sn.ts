#!/usr/bin/env -S npx tsx
/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { Command } from 'commander';
import pc from 'picocolors';
import { registerCreateSite } from '../commands/create-site';
import { registerDoctor } from '../commands/doctor';
import { registerKnowledge } from '../commands/knowledge';
import { registerModels, registerSpace } from '../commands/space';

const program = new Command('sn')
  .description('Service Next — a turnkey Knowledge Base on Contentful + Salesforce Service Cloud')
  .version('0.1.0');

registerCreateSite(program);
registerModels(program);
registerSpace(program);
registerKnowledge(program);
registerDoctor(program);

program.parseAsync().catch((e: Error & { details?: unknown }) => {
  console.error(pc.red(`\n✖ ${e.message}`));
  if (process.env.DEBUG && e.details) console.error(JSON.stringify(e.details, null, 2));
  process.exit(1);
});
