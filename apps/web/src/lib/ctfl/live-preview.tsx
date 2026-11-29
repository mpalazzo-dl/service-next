/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Contentful Live Preview: inspector tags (click-to-edit in the Contentful web app) and live updates of the data a
 * loader returned. The provider is always mounted (the live-updates hook needs it) but inspector mode and live updates
 * are only switched on in preview; on the public site inspector props are empty and `useLive()` returns its input.
 */
import { ContentfulLivePreview } from '@contentful/live-preview';
import { ContentfulLivePreviewProvider, useContentfulLiveUpdates } from '@contentful/live-preview/react';
import * as React from 'react';

const PreviewContext = React.createContext<{ enabled: boolean; locale: string }>({ enabled: false, locale: 'en-US' });

export function LivePreview({ enabled, locale, children }: { enabled: boolean; locale: string; children: React.ReactNode }) {
  const value = React.useMemo(() => ({ enabled, locale }), [enabled, locale]);
  return (
    <PreviewContext.Provider value={value}>
      <ContentfulLivePreviewProvider locale={locale} enableInspectorMode={enabled} enableLiveUpdates={enabled} debugMode={false}>
        {children}
      </ContentfulLivePreviewProvider>
    </PreviewContext.Provider>
  );
}

export const usePreview = () => React.useContext(PreviewContext);

/** Inspector props for a field: `<h1 {...cf(entry.sys.id, 'title')}>`. Empty outside preview. */
export function useInspector() {
  const { enabled, locale } = usePreview();
  return React.useCallback(
    (entryId: string | undefined, fieldId: string): Record<string, string> => {
      if (!enabled || !entryId) return {};
      return ContentfulLivePreview.getProps({ entryId, fieldId, locale }) as unknown as Record<string, string>;
    },
    [enabled, locale],
  );
}

/** Live-updating copy of loader data in preview (GraphQL shape: needs __typename + sys.id). Identity otherwise. */
export function useLive<T>(data: T): T {
  const { enabled, locale } = usePreview();
  const live = useContentfulLiveUpdates(data as never, { locale }) as T;
  return enabled ? live : data;
}
