/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * "Service Next" page in the space navigation: re-run checks, update the content model after upgrading, get the code
 * and site API keys, and manage
 * Live Preview domains without going back to the app configuration.
 */
import type { PageAppSDK } from '@contentful/app-sdk';
import { Box, Flex, Heading, Paragraph, Stack, TextLink } from '@contentful/f36-components';
import { useSDK } from '@contentful/react-apps-toolkit';
import {
  type AppInstallationParameters,
  DEFAULT_DEV_URL,
  type InstallReport,
  type PreflightResult,
} from '@service-next/setup';
import { useState } from 'react';
import { DomainsStep, GetCodeStep, InstallStep, ManagementTokenCard, PreflightStep } from '../components/steps';
import { REPO_URL, useSetupContext } from '../lib/setup-context';

export function PageScreen() {
  const sdk = useSDK<PageAppSDK>();
  const [token, setToken] = useState('');
  const ctx = useSetupContext(token);
  const params = (sdk.parameters.installation ?? {}) as AppInstallationParameters;
  const [pre, setPre] = useState<PreflightResult>();
  const [report, setReport] = useState<InstallReport>();
  const [domains, setDomains] = useState(params.domains ?? [DEFAULT_DEV_URL]);
  return (
    <Flex justifyContent="center" padding="spacingL">
      <Box style={{ maxWidth: 900, width: '100%' }}>
        <Heading as="h1">Service Next</Heading>
        <Paragraph>
          Installed {params.installedAt ? new Date(params.installedAt).toLocaleDateString() : '—'} · version{' '}
          {params.installedVersion ?? '—'} · environment <strong>{ctx.environmentId}</strong> ·{' '}
          <TextLink href={REPO_URL} target="_blank" rel="noopener noreferrer">
            Code &amp; docs
          </TextLink>
        </Paragraph>
        <Stack flexDirection="column" alignItems="stretch" spacing="spacingL" marginTop="spacingL">
          <ManagementTokenCard token={token} onToken={setToken} />
          <PreflightStep ctx={ctx} result={pre} onResult={setPre} />
          <InstallStep ctx={ctx} preflightResult={pre} report={report} onReport={setReport} />
          {params.previewSecret ? (
            <>
              <GetCodeStep
                ctx={ctx}
                previewSecret={params.previewSecret}
                webhookSecret={params.webhookSecret ?? params.previewSecret}
                siteUrl={domains[0] ?? DEFAULT_DEV_URL}
              />
              <DomainsStep
                ctx={ctx}
                domains={domains}
                onDomains={setDomains}
                previewSecret={params.previewSecret}
                webhookSecret={params.webhookSecret ?? params.previewSecret}
              />
            </>
          ) : (
            <Paragraph>
              Open the app configuration (Apps → Service Next → Configure) and click Save once to get the code, API
              keys and Live Preview set up.
            </Paragraph>
          )}
        </Stack>
      </Box>
    </Flex>
  );
}
