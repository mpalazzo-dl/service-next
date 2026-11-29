/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Taxonomy comes from the CDA REST API: GraphQL's TaxonomyConcept only exposes `id`, so labels and hierarchy are
 * fetched here once and joined onto the ids GraphQL returns. Cached in memory; the revalidate webhook purges it.
 */
import { getConfig } from '../config.server';
import { env } from '../env.server';
import { slugify } from '../utils';
import type { Concept, ConceptNode, Taxonomy } from './types';

type Localized = Record<string, string> | null | undefined;
type Links = { sys: { id: string } }[] | undefined;
const ids = (l: Links) => (l ?? []).map((x) => x.sys.id);
const pickLocale = (v: Localized, locale: string) => (v ? (v[locale] ?? Object.values(v)[0]) : undefined);

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; value: Taxonomy }>();
export const purgeTaxonomyCache = () => cache.clear();

async function fetchAll<T>(path: string, preview: boolean): Promise<T[]> {
  const { spaceId, environment, cdaHost, cpaHost, deliveryToken, previewToken } = env.contentful;
  const host = preview ? cpaHost : cdaHost;
  let url: string | undefined = `${host}/spaces/${spaceId}/environments/${environment}${path}`;
  const out: T[] = [];
  while (url) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${preview ? previewToken : deliveryToken}` } });
    if (!res.ok) throw new Error(`Contentful taxonomy ${res.status}: ${path}`);
    const body = (await res.json()) as { items: T[]; pages?: { next?: string } };
    out.push(...body.items);
    url = body.pages?.next ? `${host}${body.pages.next}` : undefined;
  }
  return out;
}

const EMPTY: Taxonomy = { schemes: [], byId: {}, childrenOf: {} };

export async function getTaxonomy(locale: string, preview = false): Promise<Taxonomy> {
  const key = `${locale}:${preview}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const wanted = getConfig().knowledge.taxonomySchemes;
  try {
    type RawScheme = { sys: { id: string }; prefLabel?: Localized; topConcepts?: Links };
    type RawConcept = {
      sys: { id: string };
      prefLabel?: Localized;
      definition?: Localized;
      broader?: Links;
      notations?: string[];
    };
    const allSchemes = await fetchAll<RawScheme>('/taxonomy/concept-schemes?limit=100', preview);
    const schemes = allSchemes
      .filter((s) => !wanted.length || wanted.includes(s.sys.id))
      .map((s) => ({ id: s.sys.id, label: pickLocale(s.prefLabel, locale) ?? s.sys.id, topConcepts: ids(s.topConcepts) }));
    const byId: Record<string, Concept> = {};
    for (const scheme of schemes) {
      const concepts = await fetchAll<RawConcept>(
        `/taxonomy/concepts?limit=200&conceptScheme=${encodeURIComponent(scheme.id)}`,
        preview,
      );
      for (const c of concepts) {
        const label = pickLocale(c.prefLabel, locale) ?? c.sys.id;
        const prev = byId[c.sys.id];
        byId[c.sys.id] = {
          id: c.sys.id,
          label,
          slug: slugify(label) || c.sys.id,
          definition: pickLocale(c.definition, locale),
          broader: ids(c.broader),
          notations: c.notations ?? [],
          schemes: [...new Set([...(prev?.schemes ?? []), scheme.id])],
        };
      }
    }
    const childrenOf: Record<string, string[]> = {};
    for (const c of Object.values(byId)) for (const p of c.broader) (childrenOf[p] ??= []).push(c.id);
    const value = { schemes, byId, childrenOf };
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (e) {
    console.error('[taxonomy]', (e as Error).message);
    return EMPTY;
  }
}

/** A concept plus all its descendants (cycle-safe). */
export function descendantsOf(t: Taxonomy, id: string): string[] {
  const out = new Set<string>();
  const walk = (x: string) => {
    if (out.has(x)) return;
    out.add(x);
    for (const c of t.childrenOf[x] ?? []) walk(c);
  };
  walk(id);
  return [...out];
}

export function conceptTree(t: Taxonomy): ConceptNode[] {
  const build = (id: string, seen: Set<string>): ConceptNode | null => {
    const c = t.byId[id];
    if (!c || seen.has(id)) return null;
    const next = new Set(seen).add(id);
    return {
      ...c,
      children: (t.childrenOf[id] ?? []).map((k) => build(k, next)).filter((n): n is ConceptNode => !!n),
    };
  };
  const roots = t.schemes.flatMap((s) =>
    s.topConcepts.length
      ? s.topConcepts
      : Object.values(t.byId)
          .filter((c) => c.schemes.includes(s.id) && !c.broader.some((b) => t.byId[b]))
          .map((c) => c.id),
  );
  return [...new Set(roots)].map((id) => build(id, new Set())).filter((n): n is ConceptNode => !!n);
}

export const findConceptBySlug = (t: Taxonomy, slug: string) =>
  Object.values(t.byId).find((c) => c.slug === slug.toLowerCase() || c.id === slug) ?? null;

export const conceptLabels = (t: Taxonomy, conceptIds: { id: string }[]) =>
  conceptIds.map((c) => t.byId[c.id]).filter((c): c is Concept => !!c);
