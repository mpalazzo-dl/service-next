/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Block registry: GraphQL __typename → component. Add a content type = add its fragment to BLOCK_SPREADS and its
 * component here (`sn create component` scaffolds both).
 */
import * as React from 'react';
import type { Embed } from '../../contentful/blocks.server';
import {
  CfAccordionsView,
  CfBannerView,
  CfCodeView,
  CfCollectionView,
  CfImageView,
  CfInfoPanelView,
  CfLockupView,
  CfSectionView,
  CfVideoView,
} from './blocks';
import { CfButtonView, CfLinkTextView } from './cf-button';

// biome-ignore lint/suspicious/noExplicitAny: registry maps typename → component with that entry type
const REGISTRY: Record<string, React.ComponentType<{ entry: any }>> = {
  RichTextSection: CfSectionView,
  Accordions: CfAccordionsView,
  Banner: CfBannerView,
  Lockup: CfLockupView,
  Collection: CfCollectionView,
  Image: CfImageView,
  VideoEmbed: CfVideoView,
  CodeEmbed: CfCodeView,
  InfoPanel: CfInfoPanelView,
  Button: CfButtonView,
  LinkText: CfLinkTextView,
};

/** Render one block. Unknown types render nothing; a block that throws is isolated so the page still renders. */
export function CfBlock({ entry }: { entry: Embed }) {
  const Component = REGISTRY[entry.__typename];
  if (!Component) return null;
  return (
    <BlockBoundary id={entry.sys.id}>
      <Component entry={entry} />
    </BlockBoundary>
  );
}

class BlockBoundary extends React.Component<{ id: string; children: React.ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error: unknown) {
    console.error(`[cf-block ${this.props.id}]`, error);
  }
  render() {
    return this.state.error ? null : this.props.children;
  }
}

export function CfPageBody({ blocks }: { blocks: Embed[] }) {
  return (
    <div className="space-y-12">
      {blocks.map((b) => (
        <CfBlock key={b.sys.id} entry={b} />
      ))}
    </div>
  );
}
