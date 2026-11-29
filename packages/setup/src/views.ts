/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { emit, envPath, type SetupContext } from './context';
import { CONTENT_GROUPS, contentModel, RECORD_TYPES } from './models';
import { isNotFound } from './transport';

/** A saved entry list view, in the shape the Contentful web app stores in the environment's UI config. */
export type EntryView = {
  id: string;
  title: string;
  contentTypeId?: string;
  contentTypeIds: string[];
  searchText: string;
  searchFilters: [string, string, string][];
  order: { fieldId: string; direction: 'ascending' | 'descending' };
  displayedFieldIds: string[];
};
export type ViewFolder = { id: string; title: string; views: EntryView[] };
type UiConfig = { sys?: { version: number }; entryListViews?: ViewFolder[] } & Record<string, unknown>;

const nameOf = (id: string) => contentModel.contentTypes.find((c) => c.id === id)?.name ?? id;
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

function view(id: string, title: string, contentTypeIds: string[], extra: Partial<EntryView> = {}): EntryView {
  return {
    id,
    title,
    ...(contentTypeIds.length === 1 && { contentTypeId: contentTypeIds[0] }),
    contentTypeIds,
    searchText: '',
    searchFilters: [],
    order: { fieldId: 'updatedAt', direction: 'descending' },
    displayedFieldIds: ['contentType', 'updatedAt', 'author'],
    ...extra,
  };
}

/**
 * The Service Next view set, following the ACES convention:
 *   default "Views" folder: the primary page types (📄 Page, 📄 Article, 📄 PDF Document)
 *   "Content Groups":       Site & Navigation, Components, SEO Metadata (multi-type views)
 *   "Content Type":         one view per content type
 *   "Article Record Types": one article view per Salesforce-style record type
 * View ids are stable (`sn-…`) so re-running the installer updates instead of duplicating.
 */
export function serviceNextViews(): { defaultViews: EntryView[]; folders: ViewFolder[] } {
  const defaultViews = CONTENT_GROUPS.pages.map((id) => view(`sn-${id}`, nameOf(id), [id]));
  const groups: ViewFolder = {
    id: 'sn-content-groups',
    title: 'Content Groups',
    views: [
      view('sn-group-pages', '📄 Pages & Articles', [...CONTENT_GROUPS.pages]),
      view('sn-group-site', '🌐 Site & Navigation', [...CONTENT_GROUPS.siteAndNavigation]),
      view('sn-group-components', '🔷 Components', [...CONTENT_GROUPS.components]),
      view('sn-group-seo', '🌐 SEO Metadata', [...CONTENT_GROUPS.seo]),
    ],
  };
  const byType: ViewFolder = {
    id: 'sn-content-type',
    title: 'Content Type',
    views: [...contentModel.contentTypes]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => view(`sn-type-${c.id}`, c.name, [c.id])),
  };
  const recordTypes: ViewFolder = {
    id: 'sn-record-types',
    title: 'Article Record Types',
    views: RECORD_TYPES.map((rt) =>
      view(`sn-rt-${slug(rt)}`, rt, ['article'], {
        searchFilters: [['fields.recordType', '', rt]],
        displayedFieldIds: ['contentType', 'recordType', 'channels', 'updatedAt', 'author'],
      }),
    ),
  };
  return { defaultViews, folders: [groups, byType, recordTypes] };
}

/**
 * Merge Service Next views into a UI config. Other folders and views are never removed or reordered.
 *  - A Service Next folder is matched by id, or by title so an ACES space's existing "Content Type" folder is reused.
 *  - Service Next views (by id) are replaced in place; new ones are appended.
 *  - A view is skipped when the folder already has an equivalent one (same content types, no filters).
 */
export function mergeViews(config: UiConfig, wanted = serviceNextViews()): UiConfig {
  const folders = [...(config.entryListViews ?? [])].map((f) => ({ ...f, views: [...f.views] }));
  const sameTypes = (a: EntryView, b: EntryView) =>
    [...(a.contentTypeIds ?? [])].sort().join() === [...(b.contentTypeIds ?? [])].sort().join();
  const upsertView = (folder: ViewFolder, v: EntryView) => {
    const i = folder.views.findIndex((x) => x.id === v.id);
    if (i >= 0) folder.views[i] = v;
    else if (
      !folder.views.some(
        (x) => !x.searchFilters?.length && !v.searchFilters.length && sameTypes(x, v) && x.contentTypeIds?.length,
      )
    )
      folder.views.push(v);
  };
  const findFolder = (id: string, title: string) =>
    folders.find((f) => f.id === id) ?? folders.find((f) => f.title.trim().toLowerCase() === title.toLowerCase());
  let def = findFolder('default', 'Views');
  if (!def) {
    def = { id: 'default', title: 'Views', views: [] };
    folders.unshift(def);
  }
  for (const v of wanted.defaultViews) upsertView(def, v);
  for (const w of wanted.folders) {
    const existing = findFolder(w.id, w.title);
    if (existing) for (const v of w.views) upsertView(existing, v);
    else folders.push({ ...w, views: [...w.views] });
  }
  return { ...config, entryListViews: folders };
}

const uiConfigPath = (ctx: SetupContext) => envPath(ctx, '/ui_config');

export async function getUiConfig(ctx: SetupContext): Promise<UiConfig> {
  try {
    return await ctx.request<UiConfig>('GET', uiConfigPath(ctx));
  } catch (e) {
    if (isNotFound(e)) return {};
    throw e;
  }
}

export async function installViews(ctx: SetupContext) {
  const current = await getUiConfig(ctx);
  const merged = mergeViews(current);
  const { sys, ...body } = merged;
  emit(ctx, 'views', 'progress', 'Saving entry list views');
  await ctx.request(
    'PUT',
    uiConfigPath(ctx),
    body,
    sys?.version ? { 'X-Contentful-Version': String(sys.version) } : {},
  );
}

/** For preflight: the Service Next folders that already exist (they will be updated, not duplicated). */
export async function existingServiceNextFolders(ctx: SetupContext): Promise<string[]> {
  const config = await getUiConfig(ctx);
  const wanted = serviceNextViews().folders;
  return (config.entryListViews ?? [])
    .filter((f) => wanted.some((w) => w.id === f.id || w.title.toLowerCase() === f.title.trim().toLowerCase()))
    .map((f) => f.title);
}
