/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Knowledge signals → Salesforce `Knowledge_Signal__c` (metadata in salesforce/force-app). Votes, comments,
 * deflections and no-result searches land next to Cases, so service managers can report on content gaps in the
 * tools they already use (the starter "Knowledge Content Gaps" report ships with the metadata).
 *
 * Replaces the hack's CMA write-and-publish on every vote, which turned a public endpoint into a CMS writer.
 */
import { isSalesforceConfigured } from '../env.server';
import { sfRequest } from './client.server';

export type SignalType = 'Vote' | 'Comment' | 'Deflection' | 'NoResults';

export type Signal = {
  type: SignalType;
  articleId?: string;
  articleNumber?: string;
  articleTitle?: string;
  vote?: 'Up' | 'Down';
  comment?: string;
  query?: string;
  url?: string;
  channel?: string;
  caseId?: string;
};

const clip = (s: string | undefined, n: number) => (s ? s.slice(0, n) : undefined);

export async function recordSignal(s: Signal): Promise<{ id: string } | null> {
  if (!isSalesforceConfigured()) return null;
  const record = {
    Type__c: s.type,
    Article_Id__c: clip(s.articleId, 64),
    Article_Number__c: clip(s.articleNumber, 40),
    Article_Title__c: clip(s.articleTitle, 255),
    Vote__c: s.vote,
    Comment__c: clip(s.comment, 32_000),
    Query__c: clip(s.query, 255),
    Url__c: clip(s.url, 255),
    Channel__c: clip(s.channel, 40),
    Case__c: s.caseId,
  };
  return sfRequest<{ id: string }>('POST', '/sobjects/Knowledge_Signal__c', record);
}

export const recordNoResults = (query: string, url: string) => recordSignal({ type: 'NoResults', query, url });
