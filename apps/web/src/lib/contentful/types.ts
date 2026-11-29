/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import type { Document } from '@contentful/rich-text-types';

export type Sys = { id: string; publishedAt?: string };
export type Entry<T extends string = string> = { __typename: T; sys: Sys };

export type CfAsset = {
  sys: Sys;
  url: string;
  title?: string | null;
  description?: string | null;
  width?: number | null;
  height?: number | null;
  contentType?: string | null;
  fileName?: string | null;
  size?: number | null;
};

export type ArticlePathNode = { slug: string; title?: string; parentArticle?: ArticlePathNode | null };

export type LinkTargetEntry =
  | { __typename: 'Page'; sys: Sys; slug: string }
  | ({ __typename: 'Article'; sys: Sys } & ArticlePathNode)
  | { __typename: 'PdfDocument'; sys: Sys; slug: string };

export type CfLink = Entry<'Link'> & { internalTitle?: string; target?: string | null; link: LinkTargetEntry | null };
export type CfExternalLink = Entry<'ExternalLink'> & { internalTitle?: string; url: string | null; target?: string | null };
export type CfModalRef = Entry<'Modal'> & { modalHeader?: string | null };
export type AnyLink = CfLink | CfExternalLink;

export type CfButton = Entry<'Button'> & {
  title: string;
  buttonStyle?: string | null;
  rightIcon?: string | null;
  link: CfLink | CfExternalLink | CfModalRef | null;
};
export type CfLinkText = Entry<'LinkText'> & { title: string; link: AnyLink | null };
export type CfImage = Entry<'Image'> & {
  internalTitle?: string;
  altText?: string | null;
  footnote?: string | null;
  image: CfAsset | null;
};

export type RichTextLinks = {
  entries?: {
    inline?: (Entry & Record<string, unknown>)[];
    block?: (Entry & Record<string, unknown>)[];
    hyperlink?: (Entry & Record<string, unknown>)[];
  };
  assets?: { block?: CfAsset[]; hyperlink?: CfAsset[] };
};
export type RichText = { json: Document; links?: RichTextLinks };

export type CfRichTextSection = Entry<'RichTextSection'> & { alignment?: string | null; bodyCopy: RichText | null };
export type CfInfoPanel = Entry<'InfoPanel'> & { type?: string | null; text: RichText | null };
export type CfAccordion = Entry<'Accordion'> & { headline: string; icon?: CfImage | null; bodyCopy: RichText | null };
export type CfAccordions = Entry<'Accordions'> & {
  hideOnDesktop?: boolean | null;
  defaultOpen?: boolean | null;
  accordionsCollection: { items: CfAccordion[] };
};
export type CfCard = Entry<'Card'> & {
  image?: CfImage | null;
  cardBody: RichText | null;
  buttonsCollection?: { items: CfButton[] };
};
export type CfCollection = Entry<'Collection'> & { display?: string | null; itemsCollection: { items: CfCard[] } };
export type CfBanner = Entry<'Banner'> & {
  headline?: string | null;
  bodyCopy?: RichText | null;
  buttonsCollection?: { items: CfButton[] };
  media?: CfImage | null;
  mediaAlignment?: string | null;
  theme?: string | null;
};
export type CfVideoEmbed = Entry<'VideoEmbed'> & { internalTitle?: string; embedCode: string };
export type CfCodeEmbed = Entry<'CodeEmbed'> & { code: string };
export type CfLockup = Entry<'Lockup'> & {
  headline?: string | null;
  subhead?: string | null;
  bodyCopy?: RichText | null;
  buttonsCollection?: { items: CfButton[] };
  media?: CfImage | CfVideoEmbed | null;
  mediaSize?: string | null;
  mediaAlignment?: string | null;
};
export type CfBlock =
  | CfRichTextSection
  | CfAccordions
  | CfBanner
  | CfLockup
  | CfCollection
  | CfImage
  | CfVideoEmbed
  | CfCodeEmbed
  | CfInfoPanel;

export type CfMetadata = {
  title?: string | null;
  description?: string | null;
  socialTitle?: string | null;
  socialDescription?: string | null;
  searchEngineVisibility?: string | null;
  searchIndex?: string | null;
  keywords?: string[] | null;
  socialImage?: { url: string; width?: number; height?: number } | null;
};

export type ArticleCard = Entry<'Article'> & {
  title: string;
  slug: string;
  summary: string | null;
  publishDate: string | null;
  recordType: string;
  channels: string[] | null;
  articleNumber: string | null;
  parentArticle: ArticlePathNode | null;
  contentfulMetadata: { concepts: { id: string }[] };
};

export type PdfRef = Entry<'PdfDocument'> & { internalTitle: string; slug: string; pdf: CfAsset | null };

export type ArticleDetail = ArticleCard & {
  keywords: string[] | null;
  nextReviewDate: string | null;
  bodyCopy: RichText | null;
  seo: CfMetadata | null;
  relatedArticlesCollection: { items: (ArticleCard | null)[] };
  attachmentsCollection: { items: (PdfRef | null)[] };
};

export type MenuItem = Entry<'MenuItem'> & { title: string; link: AnyLink | null };
export type DropdownMenu = Entry<'DropdownMenu'> & { title: string; menuItemsCollection: { items: MenuItem[] } };
export type NavItem = MenuItem | DropdownMenu | CfButton;

export type SiteSettings = Entry<'Apps'> & {
  appName: string;
  appId: string;
  copyrightText?: string | null;
  fullColorLogo?: CfImage | null;
  knockoutLogo?: CfImage | null;
  mainNavigationCollection: { items: NavItem[] };
  secondaryNavigationCollection: { items: NavItem[] };
  footerNavigationCollection: { items: MenuItem[] };
  privacyNavigationCollection: { items: MenuItem[] };
};

export type CfPage = Entry<'Page'> & {
  title: string;
  slug: string;
  specialtyPage?: string | null;
  seo: CfMetadata | null;
  pageBodyCollection: { items: (Entry | null)[] };
};

/** Taxonomy, joined from CDA REST (GraphQL only exposes concept ids). */
export type Concept = {
  id: string;
  label: string;
  slug: string;
  definition?: string;
  broader: string[];
  notations: string[];
  schemes: string[];
};
export type ConceptNode = Concept & { children: ConceptNode[] };
export type Taxonomy = {
  schemes: { id: string; label: string; topConcepts: string[] }[];
  byId: Record<string, Concept>;
  childrenOf: Record<string, string[]>;
};
