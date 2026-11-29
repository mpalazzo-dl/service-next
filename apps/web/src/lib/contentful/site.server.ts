/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { BLOCK_SPREADS } from './fragments';
import { gql } from './gql';
import { cfQuery } from './graphql.server';
import type { CfBlock, CfPage, Entry, SiteSettings } from './types';

const MENU_ITEM = /* GraphQL */ `
  __typename sys { id } title
  link { __typename ... on Link { ...LinkTarget } ... on ExternalLink { ...ExternalLinkTarget } }
`;

const SITE = gql(/* GraphQL */ `
  query Site($appId: String!, $preview: Boolean!, $locale: String!) {
    appsCollection(where: { appId: $appId }, limit: 1, preview: $preview, locale: $locale) {
      items {
        __typename sys { id } appName appId copyrightText
        fullColorLogo { ...Image }
        knockoutLogo { ...Image }
        mainNavigationCollection(limit: 8) {
          items {
            __typename ... on Entry { sys { id } }
            ... on MenuItem { ${MENU_ITEM} }
            ... on DropdownMenu { title menuItemsCollection(limit: 12) { items { ${MENU_ITEM} } } }
            ... on Button { ...Button }
          }
        }
        secondaryNavigationCollection(limit: 6) {
          items { __typename ... on Entry { sys { id } } ... on MenuItem { ${MENU_ITEM} } ... on Button { ...Button } }
        }
        footerNavigationCollection(limit: 8) { items { ${MENU_ITEM} } }
        privacyNavigationCollection(limit: 6) { items { ${MENU_ITEM} } }
      }
    }
  }
`);

/** The 🌐 Apps entry: site name, logos and the four navigation menus. */
export async function getSiteSettings(appId: string, a: { locale: string; preview: boolean }): Promise<SiteSettings | null> {
  const data = await cfQuery<{ appsCollection: { items: (SiteSettings | null)[] } }>(
    SITE,
    { appId, locale: a.locale },
    { preview: a.preview },
  );
  return data.appsCollection.items[0] ?? null;
}

const PAGE = gql(/* GraphQL */ `
  query Page($where: PageFilter!, $preview: Boolean!, $locale: String!) {
    pageCollection(where: $where, limit: 1, preview: $preview, locale: $locale) {
      items {
        __typename sys { id } title slug specialtyPage
        seo { ...Metadata }
        pageBodyCollection(limit: 40) { items { __typename ... on Entry { sys { id } } } }
      }
    }
  }
`);

/** A 📄 Page. `pageBodyCollection` holds references; resolve them with resolveBlocks(). */
export async function getPage(
  by: { slug: string } | { specialtyPage: 'Homepage' | 'Knowledge Home' },
  a: { locale: string; preview: boolean },
): Promise<CfPage | null> {
  const data = await cfQuery<{ pageCollection: { items: (CfPage | null)[] } }>(
    PAGE,
    { where: by, locale: a.locale },
    { preview: a.preview },
  );
  return data.pageCollection.items[0] ?? null;
}

const ENTRY = gql(/* GraphQL */ `
  query Entry($id: String!, $preview: Boolean!, $locale: String!) {
    entryCollection(where: { sys: { id: $id } }, limit: 1, preview: $preview, locale: $locale) {
      items { __typename sys { id } ${BLOCK_SPREADS} ... on Button { ...Button } ... on LinkText { ...LinkText } }
    }
  }
`);

/** Any single block entry (Live Preview of component types on /cf-preview/entry/:id). */
export async function getEntry(id: string, a: { locale: string; preview: boolean }): Promise<CfBlock | null> {
  const data = await cfQuery<{ entryCollection: { items: (CfBlock | null)[] } }>(
    ENTRY,
    { id, locale: a.locale },
    { preview: a.preview },
  );
  return data.entryCollection.items[0] ?? null;
}

const PDF = /* GraphQL */ `
  query Pdf($slug: String!, $preview: Boolean!) {
    pdfDocumentCollection(where: { slug: $slug }, limit: 1, preview: $preview) {
      items { internalTitle slug pdf { url fileName contentType } }
    }
  }
`;

export async function getPdf(slug: string, preview: boolean) {
  const data = await cfQuery<{
    pdfDocumentCollection: { items: ({ internalTitle: string; pdf: { url: string; fileName: string; contentType: string } | null } | null)[] };
  }>(PDF, { slug }, { preview });
  return data.pdfDocumentCollection.items[0] ?? null;
}
