/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { useRouteLoaderData } from 'react-router';

export type ServiceNextConfig = {
  site: { name: string; appId: string; defaultLocale: string; locales: string[] };
  knowledge: {
    taxonomySchemes: string[];
    recordTypes: string[];
    publicChannels: string[];
    articleTreeMaxDepth: number;
    pageSize: number;
  };
  search: { provider: 'contentful' | 'algolia' | 'vector' };
  features: { search: boolean; assistant: boolean; feedback: boolean; contactSupport: boolean; myCases: boolean };
  auth: { adapter: 'none' | 'experience-cloud' };
};

export const defineConfig = (c: ServiceNextConfig) => c;

/**
 * The part of the config (plus derived runtime flags) that is safe to send to the browser. Built by the root loader
 * from `service-next.config.ts` and the server environment.
 */
export type PublicConfig = {
  site: ServiceNextConfig['site'] & { url: string };
  knowledge: Pick<ServiceNextConfig['knowledge'], 'recordTypes' | 'pageSize'>;
  features: ServiceNextConfig['features'] & {
    /** Salesforce credentials are configured (Cases, signals). */
    salesforce: boolean;
    /** Feedback UI is shown (feature on and Salesforce configured). */
    feedbackEnabled: boolean;
    feedbackComments: boolean;
    contactSupportEnabled: boolean;
    myCasesEnabled: boolean;
  };
  chat: { orgId: string; deploymentName: string; siteUrl: string; scrtUrl: string } | null;
  contentful: { spaceId: string; environment: string };
};

/** Public config in components. */
export function useConfig(): PublicConfig {
  const data = useRouteLoaderData('root') as { config: PublicConfig } | undefined;
  if (!data) throw new Error('useConfig() must be used below the root route.');
  return data.config;
}
