/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The install engine talks to the Contentful Management API through this one function so the same code runs in the
 * CLI (fetch + personal access token) and in the Contentful app (the App SDK's `sdk.cma.raw`, which proxies through
 * the web app with the signed-in user's permissions).
 *
 * `path` is absolute from the API root, e.g. `/spaces/abc/environments/master/content_types`.
 */
export type CmaRequest = <T = unknown>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<T>;

export type CmaError = Error & { status: number; details?: unknown };

export const isCmaError = (e: unknown): e is CmaError =>
  e instanceof Error && typeof (e as CmaError).status === 'number';

export const isNotFound = (e: unknown) => isCmaError(e) && e.status === 404;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch-based transport for Node and scripts. Retries 429 and 5xx with backoff. */
export function fetchTransport(
  accessToken: string,
  { host = 'https://api.contentful.com', fetchImpl = fetch }: { host?: string; fetchImpl?: typeof fetch } = {},
): CmaRequest {
  return async function request<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(`${host}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/vnd.contentful.management.v1+json',
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if ((res.status === 429 || res.status >= 500) && attempt < 5) {
        const reset = Number(res.headers.get('x-contentful-ratelimit-reset'));
        await sleep(reset > 0 ? reset * 1000 : 500 * 2 ** attempt);
        continue;
      }
      const text = res.status === 204 ? '' : await res.text();
      const json = text ? safeJson(text) : undefined;
      if (!res.ok) {
        const message = (json as { message?: string } | undefined)?.message ?? res.statusText;
        throw Object.assign(new Error(`CMA ${method} ${path} → ${res.status} ${message}`), {
          status: res.status,
          details: json,
        });
      }
      return json as T;
    }
  } as CmaRequest;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Minimal shape of the App SDK's plain CMA client `raw` helper (contentful-management PlainClientAPI['raw']). Typed
 * structurally so this package does not depend on the SDK.
 */
export type RawCma = {
  get<T>(url: string, config?: { headers?: Record<string, string> }): Promise<T>;
  post<T>(url: string, payload?: unknown, config?: { headers?: Record<string, string> }): Promise<T>;
  put<T>(url: string, payload?: unknown, config?: { headers?: Record<string, string> }): Promise<T>;
  delete<T>(url: string, config?: { headers?: Record<string, string> }): Promise<T>;
};

/** Transport over the App SDK (`sdk.cma.raw`). Errors are normalised to `CmaError`. */
export function rawTransport(raw: RawCma): CmaRequest {
  return async function request<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const config = { headers };
    try {
      switch (method) {
        case 'GET':
          return await raw.get<T>(path, config);
        case 'POST':
          return await raw.post<T>(path, body, config);
        case 'PUT':
          return await raw.put<T>(path, body, config);
        default:
          return await raw.delete<T>(path, config);
      }
    } catch (e) {
      throw normaliseSdkError(e, method, path);
    }
  } as CmaRequest;
}

function normaliseSdkError(e: unknown, method: string, path: string): CmaError {
  const err = e as { message?: string; status?: number; statusCode?: number; response?: { status?: number } };
  let status = err.status ?? err.statusCode ?? err.response?.status ?? 0;
  let details: unknown;
  // contentful-management puts a JSON blob with status/details in `message`.
  try {
    const parsed = JSON.parse(err.message ?? '');
    status = status || parsed.status;
    details = parsed.details ?? parsed;
  } catch {
    /* not JSON */
  }
  return Object.assign(new Error(`CMA ${method} ${path} → ${status} ${err.message ?? ''}`), { status, details });
}

/**
 * Structural shape of the App SDK's plain CMA client (`sdk.cma`). Apps may not use `cma.raw`, so the engine's REST
 * paths are routed to the typed entity methods instead. Typed loosely so this package does not depend on the SDK.
 */
// biome-ignore lint/suspicious/noExplicitAny: structural client shape
export type SdkCma = Record<string, any>;

/** Thrown for a request the App SDK cannot make (e.g. preview environments). Callers can fall back to a token. */
export const isUnsupportedInApp = (e: unknown) =>
  isCmaError(e) && (e as CmaError & { unsupported?: boolean }).unsupported === true;

const unsupported = (method: string, path: string): CmaError =>
  Object.assign(new Error(`CMA ${method} ${path} is not available to apps. Use a management token or the CLI.`), {
    status: 0,
    unsupported: true,
  });

function parseQuery(qs: string | undefined): Record<string, string | number> {
  const query: Record<string, string | number> = {};
  for (const [k, v] of new URLSearchParams(qs ?? '')) query[k] = /^\d+$/.test(v) ? Number(v) : v;
  return query;
}

/**
 * Transport over the App SDK's typed plain client. Covers every request the install engine makes except
 * preview environments, which have no plain-client entity (those throw `isUnsupportedInApp`).
 */
export function sdkTransport(cma: SdkCma): CmaRequest {
  return async function request<T>(
    method: string,
    fullPath: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const [path, qs] = fullPath.split('?');
    const query = parseQuery(qs);
    const version = headers['X-Contentful-Version'] ? Number(headers['X-Contentful-Version']) : undefined;
    const withVersion = (b: unknown) => ({ ...(b as object), sys: { version } });
    const seg = path.split('/').filter(Boolean);
    const call = (): Promise<unknown> | undefined => {
      // /organizations/{org}/taxonomy/{concepts|concept-schemes}[/{id}]
      if (seg[0] === 'organizations' && seg[2] === 'taxonomy') {
        const organizationId = seg[1];
        const api = seg[3] === 'concepts' ? cma.concept : seg[3] === 'concept-schemes' ? cma.conceptScheme : undefined;
        const idKey = seg[3] === 'concepts' ? 'conceptId' : 'conceptSchemeId';
        const id = seg[4];
        if (!api) return;
        if (!id && method === 'GET') return api.getMany({ organizationId, query });
        if (id && method === 'GET') return api.get({ organizationId, [idKey]: id });
        if (id && method === 'PUT')
          return version
            ? api.update({ organizationId, [idKey]: id, version }, body)
            : api.createWithId({ organizationId, [idKey]: id }, body);
        return;
      }
      if (seg[0] !== 'spaces') return;
      const spaceId = seg[1];
      if (seg.length === 2 && method === 'GET') return cma.space.get({ spaceId });
      // Space-level resources
      if (seg[2] !== 'environments') {
        const [kind, id] = [seg[2], seg[3]];
        const s = { spaceId };
        switch (kind) {
          case 'roles':
            return method === 'GET' ? cma.role.getMany({ ...s, query }) : undefined;
          case 'api_keys':
            if (method === 'GET' && !id) return cma.apiKey.getMany({ ...s, query });
            if (method === 'POST') return cma.apiKey.create(s, body);
            if (method === 'PUT' && id) return cma.apiKey.update({ ...s, apiKeyId: id }, withVersion(body));
            return;
          case 'preview_api_keys':
            return method === 'GET' && id ? cma.previewApiKey.get({ ...s, previewApiKeyId: id }) : undefined;
          case 'webhook_definitions':
            if (method === 'GET' && !id) return cma.webhook.getMany({ ...s, query });
            if (method === 'POST') return cma.webhook.create(s, body);
            if (method === 'PUT' && id) return cma.webhook.update({ ...s, webhookDefinitionId: id }, withVersion(body));
            return;
          default:
            return;
        }
      }
      const e = { spaceId, environmentId: seg[3] };
      const [kind, id, sub, sub2] = seg.slice(4);
      if (!kind && method === 'GET') return cma.environment.get(e);
      switch (kind) {
        case 'locales':
          return method === 'GET' ? cma.locale.getMany({ ...e, query }) : undefined;
        case 'ui_config':
          if (method === 'GET') return cma.uiConfig.get(e);
          if (method === 'PUT') return cma.uiConfig.update(e, withVersion(body));
          return;
        case 'content_types': {
          if (!id) return method === 'GET' ? cma.contentType.getMany({ ...e, query }) : undefined;
          const p = { ...e, contentTypeId: id };
          if (sub === 'editor_interface') {
            if (method === 'GET') return cma.editorInterface.get(p);
            if (method === 'PUT') return cma.editorInterface.update(p, withVersion(body));
            return;
          }
          if (sub === 'published')
            return method === 'PUT' ? cma.contentType.publish(p, { sys: { version } }) : undefined;
          if (method === 'GET') return cma.contentType.get(p);
          if (method === 'PUT')
            return version ? cma.contentType.update(p, withVersion(body)) : cma.contentType.createWithId(p, body);
          return;
        }
        case 'entries': {
          if (!id) return;
          const p = { ...e, entryId: id };
          if (method === 'GET') return cma.entry.get(p);
          if (method === 'PUT')
            return version
              ? cma.entry.update(p, withVersion(body))
              : cma.entry.createWithId({ ...p, contentTypeId: headers['X-Contentful-Content-Type'] }, body);
          return;
        }
        case 'bulk_actions':
          if (id === 'publish' && method === 'POST') return cma.bulkAction.publish(e, body);
          if (id === 'actions' && sub && !sub2 && method === 'GET')
            return cma.bulkAction.get({ ...e, bulkActionId: sub });
          return;
        default:
          return;
      }
    };
    let promise: Promise<unknown> | undefined;
    try {
      promise = call();
    } catch (e) {
      throw normaliseSdkError(e, method, fullPath);
    }
    if (!promise) throw unsupported(method, fullPath);
    try {
      return (await promise) as T;
    } catch (e) {
      throw normaliseSdkError(e, method, fullPath);
    }
  } as CmaRequest;
}

/**
 * Use `primary` (the App SDK), and send requests it cannot make to `fallback` (a management token), when given.
 */
export function withFallback(primary: CmaRequest, fallback?: CmaRequest): CmaRequest {
  if (!fallback) return primary;
  return async function request<T>(...args: Parameters<CmaRequest>): Promise<T> {
    try {
      return await primary<T>(...args);
    } catch (e) {
      if (isUnsupportedInApp(e) || (isCmaError(e) && e.status === 0)) return fallback<T>(...args);
      throw e;
    }
  } as CmaRequest;
}
