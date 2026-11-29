/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Service Cloud Cases. Created and read with the integration user; every read is filtered by the signed-in user's
 * ContactId, so a customer can only ever see their own cases.
 */
import { isSfId, sfQuery, sfRequest, soql } from './client.server';

export type NewCase = {
  subject: string;
  description: string;
  name: string;
  email: string;
  contactId?: string;
  /** "Title — https://…/articles/…" lines for the articles read before opening the case. */
  viewedArticles: string[];
  deflectionQuery?: string;
};

export async function createCase(c: NewCase): Promise<{ id: string; caseNumber: string }> {
  const created = await sfRequest<{ id: string }>('POST', '/sobjects/Case', {
    Subject: c.subject.slice(0, 255),
    Description: c.description.slice(0, 32_000),
    SuppliedName: c.name.slice(0, 80),
    SuppliedEmail: c.email.slice(0, 80),
    Origin: 'Web',
    ...(isSfId(c.contactId) && { ContactId: c.contactId }),
    Viewed_Articles__c: c.viewedArticles.join('\n').slice(0, 32_000) || null,
    Deflection_Query__c: c.deflectionQuery?.slice(0, 255) || null,
  });
  const read = await sfRequest<{ CaseNumber: string }>('GET', `/sobjects/Case/${created.id}?fields=CaseNumber`);
  return { id: created.id, caseNumber: read.CaseNumber };
}

export type CaseSummary = {
  Id: string;
  CaseNumber: string;
  Subject: string | null;
  Status: string;
  Priority: string | null;
  CreatedDate: string;
  LastModifiedDate: string;
};

export async function listCases(contactId: string): Promise<CaseSummary[]> {
  if (!isSfId(contactId)) return [];
  const r = await sfQuery<CaseSummary>(
    `SELECT Id, CaseNumber, Subject, Status, Priority, CreatedDate, LastModifiedDate FROM Case WHERE ContactId = ${soql(contactId)} ORDER BY LastModifiedDate DESC LIMIT 50`,
  );
  return r.records;
}

export type CaseDetail = CaseSummary & {
  Description: string | null;
  IsClosed: boolean;
  CaseComments?: { records: { Id: string; CommentBody: string; CreatedDate: string; CreatedBy: { Name: string } }[] } | null;
};

export async function getCase(contactId: string, caseId: string): Promise<CaseDetail | null> {
  if (!isSfId(contactId) || !isSfId(caseId)) return null;
  const r = await sfQuery<CaseDetail>(
    `SELECT Id, CaseNumber, Subject, Status, Priority, CreatedDate, LastModifiedDate, Description, IsClosed,
       (SELECT Id, CommentBody, CreatedDate, CreatedBy.Name FROM CaseComments WHERE IsPublished = true ORDER BY CreatedDate ASC)
     FROM Case WHERE Id = ${soql(caseId)} AND ContactId = ${soql(contactId)} LIMIT 1`,
  );
  return r.records[0] ?? null;
}

export async function addCaseComment(contactId: string, caseId: string, body: string) {
  const owned = await getCase(contactId, caseId);
  if (!owned) throw new Response('Not found', { status: 404 });
  return sfRequest<{ id: string }>('POST', '/sobjects/CaseComment', {
    ParentId: caseId,
    CommentBody: body.slice(0, 4000),
    IsPublished: true,
  });
}
