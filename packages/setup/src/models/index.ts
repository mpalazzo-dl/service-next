/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import model from './content-model.json' with { type: 'json' };

/** A Contentful content type field as the CMA accepts it. */
export type CmaField = {
  id: string;
  name: string;
  type: string;
  localized?: boolean;
  required?: boolean;
  disabled?: boolean;
  omitted?: boolean;
  linkType?: string;
  validations?: Record<string, unknown>[];
  items?: { type: string; linkType?: string; validations?: Record<string, unknown>[] };
  defaultValue?: Record<string, unknown>;
};

export type ContentTypeDef = {
  id: string;
  name: string;
  description: string;
  displayField: string;
  fields: CmaField[];
  metadata?: { taxonomy?: { sys: { id: string; type: 'Link'; linkType: string }; required?: boolean }[] };
};

export type EditorInterfaceDef = {
  controls?: Record<string, unknown>[];
  sidebar?: Record<string, unknown>[];
  editorLayout?: unknown[];
  groupControls?: unknown[];
};

export type ServiceNextModel = {
  locales: string[];
  contentTypes: ContentTypeDef[];
  editorInterfaces: Record<string, EditorInterfaceDef>;
};

/**
 * The Service Next content model: 23 content types, Salesforce-Knowledge-shaped `article`.
 * Source of truth for the installer, the CLI (`sn models push`) and the frontend types.
 */
export const contentModel = model as ServiceNextModel;

export const CONTENT_TYPE_IDS = contentModel.contentTypes.map((c) => c.id);

/** Article record types. Mirrors Salesforce Knowledge record types. */
export const RECORD_TYPES = ['FAQ', 'How To', 'News', 'Technical Doc', 'Troubleshooting'] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

/** Article channels. Maps 1:1 to Salesforce IsVisibleInPkb / IsVisibleInCsp / IsVisibleInPrm / IsVisibleInApp. */
export const CHANNELS = ['Public', 'Customer', 'Partner', 'Internal'] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_TO_SALESFORCE: Record<Channel, string> = {
  Public: 'IsVisibleInPkb',
  Customer: 'IsVisibleInCsp',
  Partner: 'IsVisibleInPrm',
  Internal: 'IsVisibleInApp',
};

/** The taxonomy concept scheme the installer creates and binds to `article`. */
export const TOPIC_SCHEME_ID = 'cs-service-next-topics';

/** Content type groupings used for saved Views and the installer summary. */
export const CONTENT_GROUPS = {
  pages: ['page', 'article', 'pdfDocument'],
  siteAndNavigation: ['apps', 'menuItem', 'dropdownMenu', 'link', 'externalLink', 'button', 'linkText', 'modal'],
  components: [
    'richTextSection',
    'accordions',
    'accordion',
    'banner',
    'lockup',
    'collection',
    'card',
    'image',
    'codeEmbed',
    'videoEmbed',
    'infoPanel',
  ],
  seo: ['metadata'],
} as const;
