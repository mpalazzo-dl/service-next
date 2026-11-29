/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { channelsFor, getAuth } from './auth/adapters.server';
import { getConfig } from './config.server';
import { getPreviewToken } from './preview.server';

/** Everything a loader needs to fetch content for this request. */
export function requestContext(request: Request) {
  const config = getConfig();
  const previewToken = getPreviewToken(request);
  const session = getAuth().getSession(request);
  return {
    locale: config.site.defaultLocale,
    preview: !!previewToken,
    previewToken,
    session,
    channels: channelsFor(session),
  };
}
export type RequestContext = ReturnType<typeof requestContext>;
