/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
export * from './api-keys';
export * from './content-types';
export * from './context';
export * from './install';
export * from './models';
export { flattenTopics, STARTER_TOPICS, TOPIC_SCHEME, type TopicSeed } from './models/topics';
export * from './preflight';
export * from './previews';
export * from './seed';
export * from './taxonomy';
export * from './transport';
export * from './views';
export * from './webhooks';

/** The app definition name used to detect an existing Service Next app installation. */
export const APP_NAME = 'Service Next';

/** Installation parameters the Contentful app stores; `create-site` reads them so users don't type them twice. */
export type AppInstallationParameters = {
  domains?: string[];
  previewSecret?: string;
  webhookSecret?: string;
  searchProvider?: 'contentful' | 'algolia';
  installedAt?: string;
  installedVersion?: string;
};
