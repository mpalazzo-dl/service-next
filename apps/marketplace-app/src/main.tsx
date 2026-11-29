/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { locations } from '@contentful/app-sdk';
import { GlobalStyles } from '@contentful/f36-components';
import { SDKProvider, useSDK } from '@contentful/react-apps-toolkit';
import { createRoot } from 'react-dom/client';
import { ConfigScreen } from './locations/config-screen';
import { PageScreen } from './locations/page';
import { SidebarScreen } from './locations/sidebar';

function Locations() {
  const sdk = useSDK();
  if (sdk.location.is(locations.LOCATION_APP_CONFIG)) return <ConfigScreen />;
  if (sdk.location.is(locations.LOCATION_PAGE)) return <PageScreen />;
  if (sdk.location.is(locations.LOCATION_ENTRY_SIDEBAR)) return <SidebarScreen />;
  return null;
}

const root = document.getElementById('root')!;
if (window.self === window.top) {
  // Opened directly (e.g. `pnpm dev` in a browser tab) rather than inside the Contentful web app.
  root.innerHTML =
    '<p style="font-family:sans-serif;padding:2rem">This is the Service Next Contentful app. Open it from <strong>Apps</strong> in your Contentful space (app definition src: this URL).</p>';
} else {
  createRoot(root).render(
    <SDKProvider>
      <GlobalStyles />
      <Locations />
    </SDKProvider>,
  );
}
