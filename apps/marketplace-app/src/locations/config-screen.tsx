/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * App configuration = the installer: check → install → get the code → domains & Live Preview. The installation
 * parameters (domains, secrets) are saved when the user clicks Install/Save, and `pnpm create-site` reads them.
 */
import type { ConfigAppSDK } from '@contentful/app-sdk';
import { Box, Flex, Heading, Note, Paragraph, Stack } from '@contentful/f36-components';
import { useSDK } from '@contentful/react-apps-toolkit';
import {
  type AppInstallationParameters,
  DEFAULT_DEV_URL,
  generateSecret,
  type InstallReport,
  type PreflightResult,
} from '@service-next/setup';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DomainsStep, GetCodeStep, InstallStep, ManagementTokenCard, PreflightStep } from '../components/steps';
import { useSetupContext } from '../lib/setup-context';

const VERSION = '0.1.0';

export function ConfigScreen() {
  const sdk = useSDK<ConfigAppSDK>();
  const [token, setToken] = useState('');
  const ctx = useSetupContext(token);
  const [params, setParams] = useState<AppInstallationParameters>({});
  const [pre, setPre] = useState<PreflightResult>();
  const [report, setReport] = useState<InstallReport>();
  const paramsRef = useRef(params);
  paramsRef.current = params;

  useEffect(() => {
    (async () => {
      let current: AppInstallationParameters = {};
      try {
        current = ((await sdk.app.getParameters()) ?? {}) as AppInstallationParameters;
      } catch (err) {
        console.error('[service-next] could not read installation parameters', err);
      }
      setParams({
        domains: current.domains?.length ? current.domains : [DEFAULT_DEV_URL],
        previewSecret: current.previewSecret ?? generateSecret(),
        webhookSecret: current.webhookSecret ?? generateSecret(),
        searchProvider: current.searchProvider ?? 'contentful',
        installedAt: current.installedAt,
        installedVersion: current.installedVersion,
      });
      sdk.app.setReady();
    })();
  }, [sdk]);

  useEffect(() => {
    sdk.app.onConfigure(async () => {
      // Put the "Was this article helpful?" tally in the Article sidebar, once the model is installed.
      const current = await sdk.app.getCurrentState();
      const hasArticle = await sdk.cma.contentType
        .get({ contentTypeId: 'article' })
        .then(() => true)
        .catch(() => false);
      return {
        parameters: {
          ...paramsRef.current,
          installedAt: paramsRef.current.installedAt ?? new Date().toISOString(),
          installedVersion: VERSION,
        },
        targetState: {
          EditorInterface: {
            ...current?.EditorInterface,
            ...(hasArticle && { article: { sidebar: { position: 1 } } }),
          },
        },
      };
    });
  }, [sdk]);

  const onReport = useCallback((r: InstallReport) => {
    setReport(r);
    if (r.ok) setParams((p) => ({ ...p, installedAt: new Date().toISOString(), installedVersion: VERSION }));
  }, []);

  if (!params.previewSecret) return null;
  return (
    <Flex justifyContent="center" padding="spacingL">
      <Box style={{ maxWidth: 900, width: '100%' }}>
        <Heading as="h1" marginBottom="spacingXs">
          Service Next
        </Heading>
        <Paragraph marginBottom="spacingL">
          A turnkey Knowledge Base for Salesforce Service Cloud, on Contentful. This installer sets up the content model
          in <strong>{ctx.environmentId}</strong>, then links you to the open-source site and wires Live Preview to your
          domains.
        </Paragraph>
        {ctx.environmentId === 'master' && (
          <Note variant="warning" style={{ marginBottom: 24 }}>
            You're installing into <strong>master</strong>. Consider installing the app in a sandbox environment first.
          </Note>
        )}
        <Stack flexDirection="column" alignItems="stretch" spacing="spacingL">
          <ManagementTokenCard token={token} onToken={setToken} />
          <PreflightStep ctx={ctx} result={pre} onResult={setPre} />
          <InstallStep ctx={ctx} preflightResult={pre} report={report} onReport={onReport} />
          <GetCodeStep
            ctx={ctx}
            previewSecret={params.previewSecret}
            webhookSecret={params.webhookSecret!}
            siteUrl={params.domains?.[0] ?? DEFAULT_DEV_URL}
          />
          <DomainsStep
            ctx={ctx}
            domains={params.domains ?? [DEFAULT_DEV_URL]}
            onDomains={(domains) => setParams((p) => ({ ...p, domains }))}
            previewSecret={params.previewSecret}
            webhookSecret={params.webhookSecret!}
          />
        </Stack>
      </Box>
    </Flex>
  );
}
