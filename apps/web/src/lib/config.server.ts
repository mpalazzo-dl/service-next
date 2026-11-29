/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import config from '../../service-next.config';
import type { PublicConfig, ServiceNextConfig } from './config';
import { isFeedbackTallyConfigured } from './contentful/feedback.server';
import { env, isChatConfigured, isSalesforceConfigured } from './env.server';

export function getConfig(): ServiceNextConfig {
  return config;
}

export function getPublicConfig(): PublicConfig {
  const salesforce = isSalesforceConfigured();
  return {
    site: { ...config.site, url: env.site.url },
    knowledge: { recordTypes: config.knowledge.recordTypes, pageSize: config.knowledge.pageSize },
    features: {
      ...config.features,
      salesforce,
      // Votes tally on the article (Contentful) and/or become Salesforce signals; comments need Salesforce.
      feedbackEnabled: config.features.feedback && (salesforce || isFeedbackTallyConfigured()),
      feedbackComments: config.features.feedback && salesforce,
      contactSupportEnabled: config.features.contactSupport,
      myCasesEnabled: config.features.myCases && config.auth.adapter !== 'none' && salesforce,
    },
    chat: isChatConfigured() ? { ...env.chat } : null,
    contentful: { spaceId: env.contentful.spaceId, environment: env.contentful.environment },
  };
}
