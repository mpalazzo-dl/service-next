/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Article entry sidebar: "Was this article helpful?" tally. The site adds each reader vote to the article's
 * `articleFeedback` field ({up, down}); this shows it live as editors work, so low-rated articles stand out.
 */
import type { SidebarAppSDK } from '@contentful/app-sdk';
import { Box, Flex, Note, Paragraph, Text } from '@contentful/f36-components';
import tokens from '@contentful/f36-tokens';
import { useSDK } from '@contentful/react-apps-toolkit';
import { useEffect, useState } from 'react';

type Tally = { up: number; down: number };

const toTally = (v: unknown): Tally => {
  const o = (v ?? {}) as Partial<Tally>;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  return { up: n(o.up), down: n(o.down) };
};

export function SidebarScreen() {
  const sdk = useSDK<SidebarAppSDK>();
  const field = sdk.entry.fields.articleFeedback;
  const [tally, setTally] = useState<Tally>(() => toTally(field?.getValue()));

  useEffect(() => {
    sdk.window.startAutoResizer();
    return () => sdk.window.stopAutoResizer();
  }, [sdk]);

  // The site writes votes through the CMA; the web app streams those changes into the open entry.
  useEffect(() => field?.onValueChanged((v) => setTally(toTally(v))), [field]);

  if (!field) {
    return (
      <Note variant="warning">
        This content type has no <code>articleFeedback</code> field. Re-run the Service Next install to add it.
      </Note>
    );
  }

  const total = tally.up + tally.down;
  const pct = total ? Math.round((tally.up / total) * 100) : 0;
  const tone = !total ? tokens.gray500 : pct >= 70 ? tokens.green600 : pct >= 40 ? tokens.yellow600 : tokens.red600;

  return (
    <Box>
      <Paragraph marginBottom="spacingXs">
        <Text fontWeight="fontWeightDemiBold">Was this article helpful?</Text>
      </Paragraph>
      {total === 0 ? (
        <Text fontColor="gray600">No votes yet.</Text>
      ) : (
        <>
          <Flex alignItems="baseline" gap="spacingXs" marginBottom="spacingXs">
            <Text fontSize="fontSizeXl" fontWeight="fontWeightDemiBold" style={{ color: tone }}>
              {pct}%
            </Text>
            <Text fontColor="gray600">
              helpful · {total} vote{total === 1 ? '' : 's'}
            </Text>
          </Flex>
          <Box
            role="img"
            aria-label={`${tally.up} yes, ${tally.down} no`}
            style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: tokens.gray200 }}
          >
            <span style={{ width: `${pct}%`, background: tokens.green500 }} />
            <span style={{ width: `${100 - pct}%`, background: tokens.red400 }} />
          </Box>
          <Flex justifyContent="space-between" marginTop="spacingXs">
            <Text fontColor="gray700">👍 {tally.up} yes</Text>
            <Text fontColor="gray700">👎 {tally.down} no</Text>
          </Flex>
        </>
      )}
    </Box>
  );
}
