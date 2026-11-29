/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Salesforce Enhanced Chat (Messaging for In-App and Web). Route the Embedded Service deployment to an Agentforce
 * Service Agent (grounded on this KB through /api/agent/*) with Omni-Channel handoff to a human.
 * Values come from Setup → Embedded Service Deployments → your deployment → Code Snippet.
 */
import * as React from 'react';

declare global {
  interface Window {
    embeddedservice_bootstrap?: {
      settings: { language?: string };
      init: (orgId: string, deploymentName: string, siteUrl: string, opts: { scrt2URL: string }) => void;
    };
  }
}

export function EnhancedChat({ config }: { config: { orgId: string; deploymentName: string; siteUrl: string; scrtUrl: string } }) {
  React.useEffect(() => {
    if (window.embeddedservice_bootstrap || document.getElementById('sn-enhanced-chat')) return;
    const script = document.createElement('script');
    script.id = 'sn-enhanced-chat';
    script.src = `${config.siteUrl.replace(/\/$/, '')}/assets/js/bootstrap.min.js`;
    script.async = true;
    script.onload = () => {
      try {
        const es = window.embeddedservice_bootstrap!;
        es.settings.language = document.documentElement.lang.replace('-', '_') || 'en_US';
        es.init(config.orgId, config.deploymentName, config.siteUrl, { scrt2URL: config.scrtUrl });
      } catch (e) {
        console.error('[enhanced chat] init failed', e);
      }
    };
    document.body.appendChild(script);
  }, [config]);
  return null;
}
