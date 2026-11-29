/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Starter topic tree for the sample Knowledge Base (Brightline Solar). It mirrors the Salesforce data category group
 * `Products` used by the companion Salesforce seed org: each concept's notation is `<DataCategoryGroup>.<DataCategoryName>`
 * (notations are unique across a Contentful organization, so the group keeps them from colliding). That lets
 * `sn import-knowledge` and `sn sync-knowledge` map categories ↔ concepts without a lookup table.
 */
export type TopicSeed = { id: string; label: string; notation: string; definition: string; children?: TopicSeed[] };

export const TOPIC_SCHEME = {
  label: 'Service Next Topics',
  definition:
    'Help center topics. Concept notations are <DataCategoryGroup>.<DataCategoryName> from Salesforce Knowledge.',
};

export const STARTER_TOPICS: TopicSeed[] = [
  {
    id: 'sn-billing',
    label: 'Billing',
    notation: 'Products.Billing',
    definition: 'Invoices, payments and financing.',
    children: [
      {
        id: 'sn-invoices',
        label: 'Invoices',
        notation: 'Products.Invoices',
        definition: 'Reading and disputing invoices.',
      },
      {
        id: 'sn-payments',
        label: 'Payments',
        notation: 'Products.Payments',
        definition: 'Payment methods and autopay.',
      },
      { id: 'sn-financing', label: 'Financing', notation: 'Products.Financing', definition: 'Loans, leases and PPAs.' },
    ],
  },
  {
    id: 'sn-account',
    label: 'Account',
    notation: 'Products.Account',
    definition: 'Signing in and managing your profile.',
    children: [
      { id: 'sn-login', label: 'Login', notation: 'Products.Login', definition: 'Sign-in, passwords and MFA.' },
      {
        id: 'sn-profile',
        label: 'Profile',
        notation: 'Products.Profile',
        definition: 'Contact details and preferences.',
      },
    ],
  },
  {
    id: 'sn-monitoring-app',
    label: 'Monitoring App',
    notation: 'Products.Monitoring_App',
    definition: 'The monitoring app: alerts and reports.',
    children: [
      { id: 'sn-alerts', label: 'Alerts', notation: 'Products.Alerts', definition: 'System alerts and notifications.' },
      { id: 'sn-reports', label: 'Reports', notation: 'Products.Reports', definition: 'Production and usage reports.' },
    ],
  },
  {
    id: 'sn-installation',
    label: 'Installation',
    notation: 'Products.Installation',
    definition: 'Scheduling installs and permits.',
    children: [
      {
        id: 'sn-scheduling',
        label: 'Scheduling',
        notation: 'Products.Scheduling',
        definition: 'Site surveys and install dates.',
      },
      { id: 'sn-permits', label: 'Permits', notation: 'Products.Permits', definition: 'Permits and inspections.' },
    ],
  },
  {
    id: 'sn-partner-api',
    label: 'Partner API',
    notation: 'Products.Partner_API',
    definition: 'APIs and webhooks for partners.',
  },
];

export const flattenTopics = (topics = STARTER_TOPICS, parent?: string): (TopicSeed & { parent?: string })[] =>
  topics.flatMap((t) => [{ ...t, parent }, ...flattenTopics(t.children ?? [], t.id)]);
