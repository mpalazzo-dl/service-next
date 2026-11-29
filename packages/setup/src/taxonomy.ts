/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { getContentType } from './content-types';
import { emit, envPath, resolveOrganizationId, type SetupContext } from './context';
import { TOPIC_SCHEME_ID } from './models';
import { flattenTopics, STARTER_TOPICS, TOPIC_SCHEME, type TopicSeed } from './models/topics';
import { isCmaError, isNotFound } from './transport';

// Concepts and concept schemes are organization-level resources (the space-level path 404s).
const orgPath = (orgId: string, rest: string) => `/organizations/${orgId}/taxonomy${rest}`;
const link = (id: string) => ({ sys: { id, type: 'Link', linkType: 'TaxonomyConcept' } });

type Versioned = { sys: { id: string; version: number } };

export type TaxonomyAccess =
  | { ok: true; orgId: string; schemeCount: number; schemeExists: boolean; limit: number }
  | {
      ok: false;
      reason: string /** The App SDK refuses org-level taxonomy; a management token or the CLI can do it. */;
      appRestricted?: boolean;
    };

/** Contentful's default limit on concept schemes per organization. */
export const SCHEME_LIMIT = 20;

export async function checkTaxonomyAccess(ctx: SetupContext): Promise<TaxonomyAccess> {
  const orgId = await resolveOrganizationId(ctx);
  if (!orgId) return { ok: false, reason: 'Could not resolve the organization that owns this space.' };
  try {
    const schemes = await ctx.request<{ items: Versioned[]; total?: number }>(
      'GET',
      orgPath(orgId, '/concept-schemes?limit=100'),
    );
    return {
      ok: true,
      orgId,
      schemeCount: schemes.total ?? schemes.items.length,
      schemeExists: schemes.items.some((s) => s.sys.id === TOPIC_SCHEME_ID),
      limit: SCHEME_LIMIT,
    };
  } catch (e) {
    const status = isCmaError(e) ? e.status : 0;
    if (isCmaError(e) && status === 0)
      return {
        ok: false,
        appRestricted: true,
        reason:
          'Contentful apps cannot manage taxonomy, because concepts live at the organization level. Paste a management token in step 2 or run `pnpm sn space taxonomy`. If the Service Next topic scheme already exists in your organization, it will still be bound to Article.',
      };
    return {
      ok: false,
      reason:
        status === 403 || status === 401
          ? 'Taxonomy needs an organization admin or owner. Ask one to run `sn space taxonomy`, or skip topics for now.'
          : `Taxonomy API unavailable (${status || (e as Error).message}). Taxonomy may not be enabled for this organization.`,
    };
  }
}

async function upsert(ctx: SetupContext, path: string, body: unknown) {
  let version: number | undefined;
  try {
    version = (await ctx.request<Versioned>('GET', path)).sys.version;
  } catch (e) {
    if (!isNotFound(e)) throw e;
  }
  return ctx.request<Versioned>('PUT', path, body, version ? { 'X-Contentful-Version': String(version) } : {});
}

/**
 * Create (or update) the Service Next topic scheme and its concepts, then bind the scheme to `article`.
 * Pass `topics: []` to create an empty scheme for clients who bring their own taxonomy.
 */
export async function installTaxonomy(
  ctx: SetupContext,
  { topics = STARTER_TOPICS, locale = 'en-US' }: { topics?: TopicSeed[]; locale?: string } = {},
) {
  const orgId = await resolveOrganizationId(ctx);
  if (!orgId) throw new Error('Could not resolve the organization for this space.');
  const flat = flattenTopics(topics);
  // Parents first so `broader` links resolve.
  for (const [i, t] of flat.entries()) {
    emit(ctx, 'taxonomy', 'progress', `${i + 1}/${flat.length} ${t.label}`);
    await upsert(ctx, orgPath(orgId, `/concepts/${t.id}`), {
      prefLabel: { [locale]: t.label },
      definition: { [locale]: t.definition },
      notations: [t.notation],
      broader: t.parent ? [link(t.parent)] : [],
    });
  }
  await upsert(ctx, orgPath(orgId, `/concept-schemes/${TOPIC_SCHEME_ID}`), {
    prefLabel: { [locale]: TOPIC_SCHEME.label },
    definition: { [locale]: TOPIC_SCHEME.definition },
    topConcepts: topics.map((t) => link(t.id)),
    concepts: flat.map((t) => link(t.id)),
  });
  await bindSchemeToArticle(ctx);
}

/** Add the topic scheme to `article`'s taxonomy validations (keeps any other schemes already bound). */
export async function bindSchemeToArticle(ctx: SetupContext) {
  const ct = await getContentType(ctx, 'article');
  if (!ct) throw new Error('Content type "article" not found. Install the content model first.');
  const taxonomy = ct.metadata?.taxonomy ?? [];
  if (taxonomy.some((t) => t.sys.id === TOPIC_SCHEME_ID)) return 'unchanged';
  const { sys, ...body } = ct;
  const path = envPath(ctx, '/content_types/article');
  const saved = await ctx.request<Versioned>(
    'PUT',
    path,
    {
      ...body,
      metadata: {
        ...ct.metadata,
        taxonomy: [
          ...taxonomy,
          { sys: { id: TOPIC_SCHEME_ID, type: 'Link', linkType: 'TaxonomyConceptScheme' }, required: false },
        ],
      },
    },
    { 'X-Contentful-Version': String(sys.version) },
  );
  await ctx.request('PUT', `${path}/published`, undefined, { 'X-Contentful-Version': String(saved.sys.version) });
  return 'bound';
}
