/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { emit, envPath, type SetupContext } from './context';
import { type CmaField, type ContentTypeDef, contentModel, type EditorInterfaceDef } from './models';
import { isNotFound } from './transport';

type LiveField = CmaField & { deleted?: boolean };
export type LiveContentType = Omit<ContentTypeDef, 'fields'> & {
  fields: LiveField[];
  sys: { id: string; version: number; publishedVersion?: number };
};
type LiveEditorInterface = EditorInterfaceDef & { sys: { version: number } };

export type FieldIssue = { field: string; issue: string };

/**
 * How a content type that already exists in the space relates to the Service Next definition.
 *  - absent: will be created
 *  - identical: nothing to do
 *  - compatible: fields will be added or validations updated; any extra fields in the space are kept untouched
 *  - conflict: a field has a different type (Contentful cannot change a field's type), install would fail
 */
export type TypeStatus = 'absent' | 'identical' | 'compatible' | 'conflict';

export type TypeComparison = {
  id: string;
  name: string;
  status: TypeStatus;
  added: string[];
  changed: FieldIssue[];
  extra: string[];
  conflicts: FieldIssue[];
};

const shape = (f: CmaField) => [f.type, f.linkType ?? '', f.items?.type ?? '', f.items?.linkType ?? ''].join('/');

/** JSON with object keys sorted at every level, so key order never registers as a difference. */
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
          .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v ?? null);

const norm = (f: CmaField) => {
  const { disabled: _d, omitted: _o, ...rest } = f as LiveField;
  delete (rest as LiveField).deleted;
  return stable({
    ...rest,
    localized: !!rest.localized,
    required: !!rest.required,
    validations: rest.validations ?? [],
    ...(rest.items && { items: { ...rest.items, validations: rest.items.validations ?? [] } }),
  });
};

export function compareContentType(live: LiveContentType | undefined, wanted: ContentTypeDef): TypeComparison {
  const base = { id: wanted.id, name: wanted.name, added: [], changed: [], extra: [], conflicts: [] };
  if (!live) return { ...base, status: 'absent', added: wanted.fields.map((f) => f.id) };
  const liveFields = live.fields.filter((f) => !f.deleted);
  const out: TypeComparison = { ...base, status: 'identical' };
  for (const w of wanted.fields) {
    const l = liveFields.find((f) => f.id === w.id);
    if (!l) out.added.push(w.id);
    else if (shape(l) !== shape(w))
      out.conflicts.push({ field: w.id, issue: `type is ${shape(l)} in the space, Service Next needs ${shape(w)}` });
    else if (norm(l) !== norm(w)) out.changed.push({ field: w.id, issue: describe(l, w) });
  }
  for (const l of liveFields) if (!wanted.fields.some((w) => w.id === l.id)) out.extra.push(l.id);
  if (live.displayField !== wanted.displayField) {
    out.changed.push({ field: '(displayField)', issue: `${live.displayField} → ${wanted.displayField}` });
  }
  if (live.name !== wanted.name) out.changed.push({ field: '(name)', issue: `${live.name} → ${wanted.name}` });
  out.status = out.conflicts.length
    ? 'conflict'
    : out.added.length || out.changed.length || out.extra.length
      ? 'compatible'
      : 'identical';
  return out;
}

function describe(a: CmaField, b: CmaField): string {
  const keys = ['required', 'localized', 'validations', 'items', 'defaultValue', 'name'] as const;
  return keys
    .filter(
      (k) =>
        JSON.stringify(a[k] ?? (k === 'validations' ? [] : null)) !==
        JSON.stringify(b[k] ?? (k === 'validations' ? [] : null)),
    )
    .filter((k) => !(k === 'required' || k === 'localized') || !!a[k] !== !!b[k])
    .join(', ');
}

export async function getContentType(ctx: SetupContext, id: string): Promise<LiveContentType | undefined> {
  try {
    return await ctx.request<LiveContentType>('GET', envPath(ctx, `/content_types/${id}`));
  } catch (e) {
    if (isNotFound(e)) return undefined;
    throw e;
  }
}

export async function listContentTypes(ctx: SetupContext): Promise<LiveContentType[]> {
  const out: LiveContentType[] = [];
  for (let skip = 0; ; skip += 1000) {
    const page = await ctx.request<{ items: LiveContentType[]; total: number }>(
      'GET',
      envPath(ctx, `/content_types?limit=1000&skip=${skip}`),
    );
    out.push(...page.items);
    if (out.length >= page.total || !page.items.length) return out;
  }
}

/**
 * Create or update one content type and publish it, then its editor interface. Fields that exist only in the space
 * are kept (appended after ours). Taxonomy metadata in the space is preserved; binding the Service Next scheme is
 * done by the taxonomy step because the scheme must exist first.
 */
export async function pushContentType(
  ctx: SetupContext,
  def: ContentTypeDef,
  editorInterface: EditorInterfaceDef | undefined,
): Promise<'created' | 'updated' | 'unchanged'> {
  const live = await getContentType(ctx, def.id);
  const cmp = compareContentType(live, withLocale(def, ctx.defaultLocale));
  if (cmp.status === 'conflict') {
    throw new Error(
      `Content type "${def.id}" conflicts with the space: ${cmp.conflicts.map((c) => `${c.field} (${c.issue})`).join('; ')}`,
    );
  }
  const { metadata: _m, id, ...body } = withLocale(def, ctx.defaultLocale);
  const extra = live ? live.fields.filter((f) => !f.deleted && !def.fields.some((w) => w.id === f.id)) : [];
  const payload = {
    ...body,
    fields: [...def.fields, ...extra],
    ...(live?.metadata && { metadata: live.metadata }),
  };
  const path = envPath(ctx, `/content_types/${id}`);
  let version = live?.sys.version;
  let result: 'created' | 'updated' | 'unchanged' = 'unchanged';
  const needsPublish = !live || live.sys.publishedVersion !== live.sys.version - 1;
  // Extra fields that only exist in the space are kept as they are, so they alone don't need a write.
  if (!live || cmp.added.length || cmp.changed.length) {
    const saved = await ctx.request<LiveContentType>(
      'PUT',
      path,
      payload,
      version ? { 'X-Contentful-Version': String(version) } : {},
    );
    version = saved.sys.version;
    result = live ? 'updated' : 'created';
  }
  if (result !== 'unchanged' || needsPublish) {
    await ctx.request('PUT', `${path}/published`, undefined, { 'X-Contentful-Version': String(version) });
  }
  if (editorInterface)
    await pushEditorInterface(
      ctx,
      id,
      editorInterface,
      extra.map((f) => f.id),
    );
  return result;
}

async function pushEditorInterface(ctx: SetupContext, id: string, wanted: EditorInterfaceDef, extraFields: string[]) {
  const path = envPath(ctx, `/content_types/${id}/editor_interface`);
  const live = await ctx.request<LiveEditorInterface>('GET', path);
  const liveControls = (live.controls ?? []) as { fieldId: string }[];
  const controls = [...(wanted.controls ?? []), ...liveControls.filter((c) => extraFields.includes(c.fieldId))];
  // Keep app widgets someone already installed in the sidebar (e.g. a translation or SEO app).
  const liveApps = (live.sidebar ?? []).filter((w) => (w as { widgetNamespace?: string }).widgetNamespace === 'app');
  const sidebar = wanted.sidebar ? [...wanted.sidebar, ...liveApps] : live.sidebar;
  let editorLayout = wanted.editorLayout;
  if (editorLayout && extraFields.length) {
    // An editor layout must reference every field exactly once.
    const [first, ...rest] = editorLayout as { items: unknown[] }[];
    editorLayout = [{ ...first, items: [...first.items, ...extraFields.map((fieldId) => ({ fieldId }))] }, ...rest];
  }
  const body = {
    controls,
    ...(sidebar && { sidebar }),
    ...(editorLayout && { editorLayout }),
    ...(wanted.groupControls && { groupControls: wanted.groupControls }),
  };
  await ctx.request('PUT', path, body, { 'X-Contentful-Version': String(live.sys.version) });
}

/** Re-key field default values from en-US to the environment's default locale. */
export function withLocale(def: ContentTypeDef, locale = 'en-US'): ContentTypeDef {
  if (locale === 'en-US') return def;
  return {
    ...def,
    fields: def.fields.map((f) =>
      f.defaultValue ? { ...f, defaultValue: { [locale]: Object.values(f.defaultValue)[0] } } : f,
    ),
  };
}

/** Push the whole Service Next model in dependency-insensitive order (link validations may reference later types). */
export async function pushContentModel(ctx: SetupContext, { only }: { only?: string[] } = {}) {
  const types = contentModel.contentTypes.filter((t) => !only || only.includes(t.id));
  const results: Record<string, string> = {};
  for (const [i, def] of types.entries()) {
    emit(ctx, 'contentTypes', 'progress', `${i + 1}/${types.length} ${def.name}`);
    results[def.id] = await pushContentType(ctx, def, contentModel.editorInterfaces[def.id]);
  }
  return results;
}

/** Compare every Service Next type with the space. Used by preflight and `sn models diff`. */
export async function diffContentModel(ctx: SetupContext): Promise<TypeComparison[]> {
  const live = await listContentTypes(ctx);
  return contentModel.contentTypes.map((def) =>
    compareContentType(
      live.find((l) => l.sys.id === def.id),
      withLocale(def, ctx.defaultLocale),
    ),
  );
}
