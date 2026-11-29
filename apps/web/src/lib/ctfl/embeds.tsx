/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import * as React from 'react';
import type { EmbedMap } from '../contentful/blocks.server';

/** Resolved rich-text embeds for the current route (from the loader), looked up by entry id. */
const EmbedContext = React.createContext<EmbedMap>({});

export function EmbedProvider({ embeds, children }: { embeds: EmbedMap; children: React.ReactNode }) {
  return <EmbedContext.Provider value={embeds}>{children}</EmbedContext.Provider>;
}

export const useEmbeds = () => React.useContext(EmbedContext);
