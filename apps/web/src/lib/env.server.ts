/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-only environment. Nothing here is exposed to the browser; only `PUBLIC__*` variables are (Vite envPrefix).
 * Legacy ACES names (NEXT_PUBLIC_CF_*) are accepted as fallbacks so an ACES `.env` keeps working.
 */
const pick = (...names: string[]) => {
  for (const n of names) {
    const v = process.env[n];
    if (v) return v;
  }
  return undefined;
};

export const env = {
  contentful: {
    spaceId: pick('CONTENTFUL_SPACE_ID', 'NEXT_PUBLIC_CF_SPACE') ?? '',
    environment: pick('CONTENTFUL_ENVIRONMENT', 'NEXT_PUBLIC_CF_ENVIRONMENT') ?? 'master',
    deliveryToken: pick('CONTENTFUL_DELIVERY_TOKEN', 'NEXT_PUBLIC_CF_ACCESS_TOKEN') ?? '',
    previewToken: pick('CONTENTFUL_PREVIEW_TOKEN', 'NEXT_PUBLIC_CF_PREVIEW_ACCESS_TOKEN') ?? '',
    previewSecret: pick('CONTENTFUL_PREVIEW_SECRET', 'NEXT_PUBLIC_CF_PREVIEW_SECRET') ?? '',
    webhookSecret: pick('CONTENTFUL_WEBHOOK_SECRET', 'CONTENTFUL_PREVIEW_SECRET') ?? '',
    graphqlHost: pick('CONTENTFUL_GRAPHQL_HOST') ?? 'https://graphql.contentful.com',
    cdaHost: pick('CONTENTFUL_CDA_HOST') ?? 'https://cdn.contentful.com',
    cpaHost: pick('CONTENTFUL_CPA_HOST') ?? 'https://preview.contentful.com',
    /**
     * Optional. Lets "Was this article helpful?" votes tally onto the article (`articleFeedback`). Use a token from a
     * dedicated user whose role can only edit and publish Article. Deliberately separate from the CLI's management token.
     */
    feedbackToken: pick('CONTENTFUL_FEEDBACK_TOKEN') ?? '',
  },
  site: {
    url: pick('PUBLIC__app__siteUrl', 'NEXT_PUBLIC_SITE_URL') ?? 'http://localhost:3000',
  },
  salesforce: {
    /** My Domain, e.g. https://acme.my.salesforce.com */
    domain: pick('SF_DOMAIN')?.replace(/\/$/, '') ?? '',
    clientId: pick('SF_CLIENT_ID') ?? '',
    clientSecret: pick('SF_CLIENT_SECRET') ?? '',
    apiVersion: pick('SF_API_VERSION') ?? 'v62.0',
    /** Experience Cloud site URL for the OIDC auth adapter, e.g. https://acme.my.site.com/help */
    experienceCloudUrl: pick('SF_EXPERIENCE_CLOUD_URL')?.replace(/\/$/, '') ?? '',
    authClientId: pick('SF_AUTH_CLIENT_ID') ?? '',
    authClientSecret: pick('SF_AUTH_CLIENT_SECRET') ?? '',
  },
  chat: {
    orgId: pick('PUBLIC__app__chat__orgId') ?? '',
    deploymentName: pick('PUBLIC__app__chat__deploymentName') ?? '',
    siteUrl: pick('PUBLIC__app__chat__siteUrl') ?? '',
    scrtUrl: pick('PUBLIC__app__chat__scrtUrl') ?? '',
  },
  /** Shared key Agentforce sends in `x-service-next-key` (Named Credential custom header). */
  agentApiKey: pick('SERVICE_NEXT_AGENT_API_KEY') ?? '',
  /** Signs session and preview cookies. Falls back to the preview secret. */
  sessionSecret: pick('SESSION_SECRET', 'CONTENTFUL_PREVIEW_SECRET', 'NEXT_PUBLIC_CF_PREVIEW_SECRET') ?? 'dev-only-secret',
};

export const isContentfulConfigured = () => !!(env.contentful.spaceId && env.contentful.deliveryToken);
export const isSalesforceConfigured = () =>
  !!(env.salesforce.domain && env.salesforce.clientId && env.salesforce.clientSecret);
export const isChatConfigured = () => !!(env.chat.orgId && env.chat.deploymentName && env.chat.siteUrl && env.chat.scrtUrl);
