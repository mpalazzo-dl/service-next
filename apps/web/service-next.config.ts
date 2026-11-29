/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Service Next site configuration. Code-level choices live here; credentials live in `.env` (see `.env.example`).
 * Read it with `getConfig()` on the server and `useConfig()` in components (public part only).
 */
import { defineConfig } from './src/lib/config';

export default defineConfig({
  site: {
    /** Fallback when the Contentful 🌐 Apps entry has no app name. */
    name: 'Help Center',
    /** Which 🌐 Apps entry holds the navigation and logos (its `appId` field). */
    appId: 'service-next',
    defaultLocale: 'en-US',
    locales: ['en-US'],
  },

  knowledge: {
    /** Taxonomy concept schemes that drive topics, filters and facets. */
    taxonomySchemes: ['cs-service-next-topics'],
    recordTypes: ['FAQ', 'How To', 'News', 'Technical Doc', 'Troubleshooting'],
    /** Channels anonymous visitors can see. Signed-in users get their channels from the auth adapter. */
    publicChannels: ['Public'],
    /** Must match the fixed-depth parent chain in the GraphQL fragments. */
    articleTreeMaxDepth: 3,
    pageSize: 15,
  },

  search: {
    /** 'contentful' ships today. 'algolia' and 'vector' are coming soon (see @service-next/search SEARCH_PROVIDERS). */
    provider: 'contentful',
  },

  features: {
    search: true,
    /** Retrieval-only assistant. Replaced by Enhanced Chat when Salesforce chat is configured. */
    assistant: true,
    /** Article votes → Salesforce Knowledge_Signal__c. Hidden when Salesforce isn't configured. */
    feedback: true,
    /** "Contact support" page with case deflection; creates a Salesforce Case. */
    contactSupport: true,
    /** "My cases" pages. Needs an auth adapter other than 'none'. */
    myCases: true,
  },

  auth: {
    /** 'none' (anonymous KB) or 'experience-cloud' (Salesforce Experience Cloud / Customer Identity OIDC). */
    adapter: 'none',
  },
});
