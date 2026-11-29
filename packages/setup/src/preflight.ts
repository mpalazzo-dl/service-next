/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { diffContentModel, listContentTypes, type TypeComparison } from './content-types';
import { envPath, type SetupContext, spacePath } from './context';
import { CONTENT_TYPE_IDS } from './models';
import { listPreviewEnvironments } from './previews';
import { checkTaxonomyAccess, type TaxonomyAccess } from './taxonomy';
import { isCmaError } from './transport';
import { existingServiceNextFolders } from './views';

export type CheckStatus = 'ok' | 'warn' | 'block';
export type Check = { id: string; title: string; status: CheckStatus; detail: string; items?: string[] };
export type PreflightResult = {
  status: CheckStatus;
  checks: Check[];
  contentTypes: TypeComparison[];
  taxonomy: TaxonomyAccess | undefined;
  defaultLocale: string;
};

/** Warn above this many content types per environment (the lowest common plan limit). */
export const CONTENT_TYPE_SOFT_LIMIT = 48;

const worst = (checks: Check[]): CheckStatus =>
  checks.some((c) => c.status === 'block') ? 'block' : checks.some((c) => c.status === 'warn') ? 'warn' : 'ok';

/**
 * Inspect the target space/environment without writing anything. A `block` means install would fail or damage
 * content (e.g. a field type conflict); `warn` needs acknowledgement; `ok` is clear to install.
 */
export async function preflight(ctx: SetupContext): Promise<PreflightResult> {
  const checks: Check[] = [];
  let defaultLocale = 'en-US';

  // 1. Access to the space and environment.
  try {
    await ctx.request('GET', envPath(ctx));
  } catch (e) {
    const status = isCmaError(e) ? e.status : 0;
    checks.push({
      id: 'access',
      title: 'Space access',
      status: 'block',
      detail:
        status === 404
          ? `Environment "${ctx.environmentId}" was not found in space ${ctx.spaceId}.`
          : `Cannot read the environment (${status || (e as Error).message}). Check the token and your space role.`,
    });
    return { status: 'block', checks, contentTypes: [], taxonomy: undefined, defaultLocale };
  }
  checks.push({
    id: 'environment',
    title: 'Environment',
    status: ctx.environmentId === 'master' ? 'warn' : 'ok',
    detail:
      ctx.environmentId === 'master'
        ? 'Installing into master changes the production content model. Prefer a sandbox environment, then merge.'
        : `Installing into "${ctx.environmentId}".`,
  });

  // 2. Space admin (content types, UI config and preview environments need it).
  try {
    await ctx.request('GET', spacePath(ctx, '/roles?limit=1'));
    checks.push({ id: 'role', title: 'Permissions', status: 'ok', detail: 'You can manage the content model.' });
  } catch {
    checks.push({
      id: 'role',
      title: 'Permissions',
      status: 'warn',
      detail: 'You may not be a space admin. Content types, Views and Live Preview settings need admin rights.',
    });
  }

  // 3. Locales.
  const locales = await ctx.request<{ items: { code: string; default: boolean }[] }>('GET', envPath(ctx, '/locales'));
  defaultLocale = locales.items.find((l) => l.default)?.code ?? 'en-US';
  ctx.defaultLocale ??= defaultLocale;
  checks.push({
    id: 'locale',
    title: 'Default locale',
    status: defaultLocale === 'en-US' ? 'ok' : 'warn',
    detail:
      defaultLocale === 'en-US'
        ? 'en-US'
        : `Default locale is ${defaultLocale}. Field defaults and sample content will use ${defaultLocale}; the site's locale config must match.`,
  });

  // 4. Content type conflicts.
  const contentTypes = await diffContentModel(ctx);
  const by = (s: TypeComparison['status']) => contentTypes.filter((c) => c.status === s);
  const conflicts = by('conflict');
  const compatible = by('compatible');
  checks.push({
    id: 'contentTypes',
    title: 'Content types',
    status: conflicts.length ? 'block' : compatible.length ? 'warn' : 'ok',
    detail: conflicts.length
      ? `${conflicts.length} content type(s) conflict with existing ones and cannot be changed in place.`
      : compatible.length
        ? `${by('absent').length} new, ${compatible.length} will be updated (extra fields in the space are kept), ${by('identical').length} already up to date.`
        : `${by('absent').length} new, ${by('identical').length} already up to date.`,
    items: [
      ...conflicts.map((c) => `✖ ${c.id}: ${c.conflicts.map((x) => `${x.field} — ${x.issue}`).join('; ')}`),
      ...compatible.map(
        (c) =>
          `△ ${c.id}: ${[
            c.added.length && `adds ${c.added.join(', ')}`,
            c.changed.length && `updates ${c.changed.map((x) => x.field).join(', ')}`,
            c.extra.length && `keeps ${c.extra.join(', ')}`,
          ]
            .filter(Boolean)
            .join(' · ')}`,
      ),
    ],
  });

  // 5. Content type count.
  const live = await listContentTypes(ctx);
  const total = new Set([...live.map((c) => c.sys.id), ...CONTENT_TYPE_IDS]).size;
  checks.push({
    id: 'contentTypeLimit',
    title: 'Content type count',
    status: total > CONTENT_TYPE_SOFT_LIMIT ? 'warn' : 'ok',
    detail: `${total} content types after install${total > CONTENT_TYPE_SOFT_LIMIT ? `; this exceeds ${CONTENT_TYPE_SOFT_LIMIT}, check your plan's limit` : ''}.`,
  });

  // 6. Taxonomy.
  const taxonomy = await checkTaxonomyAccess(ctx);
  checks.push(
    !taxonomy.ok
      ? {
          id: 'taxonomy',
          title: 'Topics (taxonomy)',
          status: 'warn',
          detail: `${taxonomy.reason} Topics will be skipped.`,
        }
      : !taxonomy.schemeExists && taxonomy.schemeCount >= taxonomy.limit
        ? {
            id: 'taxonomy',
            title: 'Topics (taxonomy)',
            status: 'warn',
            detail: `The organization already has ${taxonomy.schemeCount} of ${taxonomy.limit} concept schemes. Topics will be skipped.`,
          }
        : {
            id: 'taxonomy',
            title: 'Topics (taxonomy)',
            status: 'ok',
            detail: taxonomy.schemeExists
              ? 'The Service Next topic scheme exists and will be updated.'
              : `A topic scheme will be created (${taxonomy.schemeCount + 1} of ${taxonomy.limit}).`,
          },
  );

  // 7. Views and Live Preview (informational: both are merged, never duplicated).
  const folders = await existingServiceNextFolders(ctx).catch(() => []);
  checks.push({
    id: 'views',
    title: 'Saved Views',
    status: 'ok',
    detail: folders.length
      ? `Will update: ${folders.join(', ')}.`
      : 'Content Groups, Content Type and Article Record Types folders will be added.',
  });
  const previews = await listPreviewEnvironments(ctx).catch(() => []);
  const ours = previews.filter((p) => p.name.startsWith('Service Next – '));
  checks.push({
    id: 'previews',
    title: 'Live Preview',
    status: 'ok',
    detail: ours.length ? `Existing: ${ours.map((p) => p.name).join(', ')}.` : 'Configured in the Domains step.',
  });

  return { status: worst(checks), checks, contentTypes, taxonomy, defaultLocale };
}
