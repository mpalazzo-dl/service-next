/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { CmaRequest } from './transport';

export type Logger = (event: ProgressEvent) => void;

export type ProgressEvent = {
  step: string;
  status: 'start' | 'progress' | 'done' | 'skip' | 'warn' | 'error';
  message: string;
};

/** Everything an engine function needs: a CMA transport and the target space/environment. */
export type SetupContext = {
  request: CmaRequest;
  spaceId: string;
  environmentId: string;
  /** Needed for taxonomy (concepts and schemes are organization-level). Resolved from the space when omitted. */
  organizationId?: string;
  /** The environment's default locale; field default values are keyed by it. Defaults to en-US. */
  defaultLocale?: string;
  log?: Logger;
};

export const envPath = (ctx: SetupContext, rest = '') =>
  `/spaces/${ctx.spaceId}/environments/${ctx.environmentId}${rest}`;
export const spacePath = (ctx: SetupContext, rest = '') => `/spaces/${ctx.spaceId}${rest}`;

export const emit = (ctx: SetupContext, step: string, status: ProgressEvent['status'], message: string) =>
  ctx.log?.({ step, status, message });

type Sys = { sys: { id: string; version: number; publishedVersion?: number; organization?: { sys: { id: string } } } };

export async function resolveOrganizationId(ctx: SetupContext): Promise<string | undefined> {
  if (ctx.organizationId) return ctx.organizationId;
  try {
    const space = await ctx.request<Sys>('GET', spacePath(ctx));
    ctx.organizationId = space.sys.organization?.sys.id;
  } catch {
    /* no access */
  }
  return ctx.organizationId;
}

export type { Sys };
