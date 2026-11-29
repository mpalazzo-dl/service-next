/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { ConfigAppSDK, PageAppSDK } from '@contentful/app-sdk';
import { useCMA, useSDK } from '@contentful/react-apps-toolkit';
import { fetchTransport, type SdkCma, type SetupContext, sdkTransport, withFallback } from '@service-next/setup';
import { useMemo } from 'react';

/**
 * The install engine's context inside the Contentful web app: CMA calls go through the App SDK's typed client
 * (`sdk.cma`) with the signed-in user's permissions. Apps may not use `cma.raw`, so `sdkTransport` maps each
 * request to an entity method; the few it can't make (preview environments) fall back to a pasted token.
 */
export function useSetupContext(managementToken?: string, log?: SetupContext['log']): SetupContext {
  const sdk = useSDK<ConfigAppSDK | PageAppSDK>();
  const cma = useCMA();
  return useMemo(
    () => ({
      request: withFallback(
        sdkTransport(cma as unknown as SdkCma),
        managementToken?.trim() ? fetchTransport(managementToken.trim()) : undefined,
      ),
      spaceId: sdk.ids.space,
      environmentId: sdk.ids.environmentAlias ?? sdk.ids.environment,
      organizationId: sdk.ids.organization,
      log,
    }),
    [cma, sdk.ids, managementToken, log],
  );
}

export const REPO_URL =
  (import.meta.env.VITE_SERVICE_NEXT_REPO as string | undefined) ?? 'https://github.com/mpalazzo-dl/service-next';
export const REPO_BRANCH = (import.meta.env.VITE_SERVICE_NEXT_BRANCH as string | undefined) ?? 'main';
