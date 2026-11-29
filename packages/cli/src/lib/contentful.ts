/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  APP_NAME,
  type AppInstallationParameters,
  fetchTransport,
  type ProgressEvent,
  type SetupContext,
} from '@service-next/setup';
import pc from 'picocolors';
import { envName, readEnv } from './env';

export type ConnectOptions = {
  spaceId?: string;
  environmentId?: string;
  managementToken?: string;
  allowMaster?: boolean;
  write?: boolean;
  quiet?: boolean;
};

const ICON: Record<ProgressEvent['status'], string> = {
  start: pc.cyan('›'),
  progress: pc.dim('·'),
  done: pc.green('✔'),
  skip: pc.yellow('↷'),
  warn: pc.yellow('▲'),
  error: pc.red('✖'),
};

export function consoleLogger(verbose = false) {
  return (e: ProgressEvent) => {
    if (e.status === 'progress' && !verbose) return;
    console.log(`${ICON[e.status]} ${pc.bold(e.step)} ${e.message}`);
  };
}

/** A SetupContext from flags or `.env`. Writing to `master` needs --allow-master. */
export function connect(opts: ConnectOptions = {}): SetupContext {
  const spaceId = opts.spaceId ?? readEnv('spaceId');
  const environmentId = opts.environmentId ?? readEnv('environment') ?? 'master';
  const token = opts.managementToken ?? readEnv('managementToken');
  if (!spaceId || !token) {
    throw new Error(`Set ${envName('spaceId')} and ${envName('managementToken')} in .env, or run \`sn create-site\`.`);
  }
  if (opts.write !== false && environmentId === 'master' && !opts.allowMaster) {
    throw new Error('Refusing to write to the master environment. Re-run with --allow-master if you mean it.');
  }
  return { request: fetchTransport(token), spaceId, environmentId, log: opts.quiet ? undefined : consoleLogger() };
}

type AppInstallation = { sys: { appDefinition: { sys: { id: string } } }; parameters?: AppInstallationParameters };
type AppDefinition = { sys: { id: string }; name: string };

/** Find the Service Next Contentful app in this environment and return its installation parameters. */
export async function findAppInstallation(ctx: SetupContext): Promise<AppInstallationParameters | undefined> {
  try {
    const installs = await ctx.request<{ items: AppInstallation[]; includes?: { AppDefinition?: AppDefinition[] } }>(
      'GET',
      `/spaces/${ctx.spaceId}/environments/${ctx.environmentId}/app_installations?limit=100`,
    );
    const defs = installs.includes?.AppDefinition ?? [];
    const ours = installs.items.find((i) =>
      defs.some((d) => d.sys.id === i.sys.appDefinition.sys.id && d.name === APP_NAME),
    );
    return ours?.parameters;
  } catch {
    return undefined;
  }
}
