/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 *   sn import-knowledge   Salesforce Knowledge → Contentful (one-time migration or refresh)
 *   sn sync-knowledge     Contentful → Salesforce Knowledge (one-way publish, for orgs whose agents work in the
 *                         Service Console Knowledge component)
 *
 * Mapping (both directions):
 *   RecordType            ↔ recordType        (FAQ↔FAQ, Procedure↔How To, News↔News; see RECORD_TYPES)
 *   IsVisibleInPkb/Csp/Prm/App ↔ channels     (Public/Customer/Partner/Internal)
 *   Data category         ↔ topic concept     (concept notation "<Group>.<DataCategoryName>")
 *   KnowledgeArticleId    ↔ sfArticleId,  ArticleNumber ↔ articleNumber,  UrlName ↔ slug
 */
import { documentToHtmlString } from '@contentful/rich-text-html-renderer';
import { bulkPublish, CHANNEL_TO_SALESFORCE, CHANNELS, type SetupContext, isNotFound } from '@service-next/setup';
import type { Command } from 'commander';
import pc from 'picocolors';
import { connect } from '../lib/contentful';
import { htmlToRichText } from '../lib/html-to-rich-text';
import { type SfClient, sfConfigFromEnv, sfConnect, soql } from '../lib/salesforce';

/** Salesforce record type DeveloperName → Contentful recordType, and the reverse for sync. Edit for your org. */
export const RECORD_TYPES: Record<string, string> = { FAQ: 'FAQ', Procedure: 'How To', News: 'News' };
const REVERSE_RECORD_TYPES: Record<string, string> = {
  FAQ: 'FAQ',
  'How To': 'Procedure',
  News: 'News',
  'Technical Doc': 'Procedure',
  Troubleshooting: 'FAQ',
};

type KnowledgeVersion = {
  Id: string;
  KnowledgeArticleId: string;
  Title: string;
  UrlName: string;
  Summary: string | null;
  ArticleNumber: string;
  LastPublishedDate: string;
  RecordType: { DeveloperName: string } | null;
  IsVisibleInPkb: boolean;
  IsVisibleInCsp: boolean;
  IsVisibleInPrm: boolean;
  IsVisibleInApp: boolean;
} & Record<string, unknown>;

type Concept = { sys: { id: string }; notations?: string[]; prefLabel?: Record<string, string> };

async function orgConcepts(ctx: SetupContext, orgId: string | undefined): Promise<Concept[]> {
  if (!orgId) return [];
  try {
    const out: Concept[] = [];
    let path: string | undefined = `/organizations/${orgId}/taxonomy/concepts?limit=1000`;
    while (path) {
      const page: { items: Concept[]; pages?: { next?: string } } = await ctx.request('GET', path);
      out.push(...page.items);
      path = page.pages?.next;
    }
    return out;
  } catch {
    console.log(pc.yellow('  ▲ Could not read taxonomy concepts (needs org access); articles will be imported without topics.'));
    return [];
  }
}

const sfChannels = (a: KnowledgeVersion) =>
  CHANNELS.filter((c) => a[CHANNEL_TO_SALESFORCE[c]] === true);

/** Find which body fields the org's Knowledge object has (custom fields differ per org). */
async function bodyFields(sf: SfClient): Promise<string[]> {
  const describe = await sf.request<{ fields: { name: string; type: string }[] }>('GET', '/sobjects/Knowledge__kav/describe');
  return describe.fields.filter((f) => f.type === 'textarea' && f.name.endsWith('__c')).map((f) => f.name);
}

async function uploadImage(ctx: SetupContext, sf: SfClient, src: string, alt: string, locale: string): Promise<string | null> {
  try {
    const { data, contentType } = await sf.download(src);
    const token = process.env.CONTENTFUL_MANAGEMENT_TOKEN ?? process.env.NEXT_CF_MANAGEMENT_TOKEN;
    const up = await fetch(`https://upload.contentful.com/spaces/${ctx.spaceId}/uploads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
      body: data,
    });
    const upload = (await up.json()) as { sys: { id: string } };
    const id = `sfimg-${Buffer.from(src).toString('base64url').slice(-40)}`;
    const path = `/spaces/${ctx.spaceId}/environments/${ctx.environmentId}/assets/${id}`;
    try {
      await ctx.request('GET', path);
      return id; // already imported
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
    await ctx.request('PUT', path, {
      fields: {
        title: { [locale]: alt || 'Knowledge image' },
        file: {
          [locale]: {
            contentType,
            fileName: `${id}.${contentType.split('/')[1]?.split(';')[0] ?? 'png'}`,
            uploadFrom: { sys: { type: 'Link', linkType: 'Upload', id: upload.sys.id } },
          },
        },
      },
    });
    await ctx.request('PUT', `${path}/files/${locale}/process`);
    for (let i = 0; i < 20; i++) {
      const a = await ctx.request<{ sys: { version: number }; fields: { file?: Record<string, { url?: string }> } }>('GET', path);
      if (a.fields.file?.[locale]?.url) {
        await ctx.request('PUT', `${path}/published`, undefined, { 'X-Contentful-Version': String(a.sys.version) });
        return id;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  } catch (e) {
    console.log(pc.yellow(`  ▲ image skipped (${(e as Error).message})`));
  }
  return null;
}

async function importKnowledge(o: { dry?: boolean; limit?: string; images: boolean; language: string }) {
  const sfc = sfConfigFromEnv();
  if (!sfc) throw new Error('Set SF_DOMAIN, SF_CLIENT_ID and SF_CLIENT_SECRET (run `sn create-site`).');
  const sf = await sfConnect(sfc);
  const ctx = connect({ write: !o.dry });
  const locale = 'en-US';
  const fields = await bodyFields(sf);
  console.log(pc.dim(`Body fields: ${fields.join(', ') || '(none)'}`));
  const articles = await sf.query<KnowledgeVersion>(
    `SELECT Id, KnowledgeArticleId, Title, UrlName, Summary, ArticleNumber, LastPublishedDate, RecordType.DeveloperName,
            IsVisibleInPkb, IsVisibleInCsp, IsVisibleInPrm, IsVisibleInApp ${fields.map((f) => `, ${f}`).join('')}
     FROM Knowledge__kav WHERE PublishStatus = 'Online' AND Language = ${soql(o.language)}
     ${o.limit ? `LIMIT ${Number(o.limit)}` : ''}`,
  );
  const selections = await sf.query<{ ParentId: string; DataCategoryGroupName: string; DataCategoryName: string }>(
    'SELECT ParentId, DataCategoryGroupName, DataCategoryName FROM Knowledge__DataCategorySelection',
  );
  const space = await ctx.request<{ sys: { organization?: { sys: { id: string } } } }>('GET', `/spaces/${ctx.spaceId}`);
  const concepts = await orgConcepts(ctx, space.sys.organization?.sys.id);
  const byNotation = new Map(concepts.flatMap((c) => (c.notations ?? []).map((n) => [n, c.sys.id] as const)));
  const bySlug = new Map(articles.map((a) => [a.UrlName, `sf-${a.KnowledgeArticleId}`]));
  console.log(`${articles.length} online articles, ${selections.length} category selections, ${byNotation.size} mapped topics\n`);

  const tally = { created: 0, updated: 0, skipped: 0, failed: 0 };
  const toPublish: { sys: { id: string; version: number } }[] = [];
  for (const a of articles) {
    const recordType = RECORD_TYPES[a.RecordType?.DeveloperName ?? ''];
    if (!recordType) {
      console.log(pc.yellow(`  skip ${a.UrlName}: unmapped record type "${a.RecordType?.DeveloperName}" (edit RECORD_TYPES)`));
      tally.skipped++;
      continue;
    }
    const html = fields.map((f) => a[f]).filter((v): v is string => typeof v === 'string' && !!v.trim());
    if (!html.length) {
      tally.skipped++;
      continue;
    }
    const id = `sf-${a.KnowledgeArticleId}`;
    const images: Promise<string | null>[] = [];
    const imageIds = new Map<string, string>();
    if (o.images && !o.dry) {
      for (const m of html.join('').matchAll(/<img[^>]+src="([^"]+)"[^>]*?(?:alt="([^"]*)")?/g)) {
        images.push(uploadImage(ctx, sf, m[1], m[2] ?? '', locale).then((assetId) => (assetId && imageIds.set(m[1], assetId), assetId)));
      }
      await Promise.all(images);
    }
    const bodyCopy = htmlToRichText(html.join('\n'), {
      resolveLink: (href) => {
        const m = href.match(/\/articles\/(?:[^/]+\/)?Knowledge\/([^/?#]+)/);
        if (m) return bySlug.has(m[1]) ? { entryId: bySlug.get(m[1])! } : null;
        return /^https?:\/\//.test(href) ? { url: href } : null;
      },
      resolveImage: (src) => imageIds.get(src) ?? null,
    });
    const tags = selections
      .filter((s) => s.ParentId === a.Id)
      .map((s) => byNotation.get(`${s.DataCategoryGroupName}.${s.DataCategoryName}`))
      .filter((c): c is string => !!c);
    const channels = sfChannels(a);
    console.log(`  ${pc.cyan(id)} ${recordType.padEnd(11)} ${a.UrlName.slice(0, 44).padEnd(44)} ${channels.join('/')} ${tags.length ? `topics=${tags.join(',')}` : ''}`);
    if (o.dry) continue;
    try {
      const L = (v: unknown) => ({ [locale]: v });
      const seoId = `${id}-seo`.slice(0, 64);
      const write = async (entryId: string, contentType: string, f: Record<string, unknown>, concepts: string[] = []) => {
        const path = `/spaces/${ctx.spaceId}/environments/${ctx.environmentId}/entries/${entryId}`;
        let version: number | undefined;
        try {
          version = (await ctx.request<{ sys: { version: number } }>('GET', path)).sys.version;
        } catch (e) {
          if (!isNotFound(e)) throw e;
        }
        const body = {
          fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, L(v)])),
          metadata: { tags: [], concepts: concepts.map((c) => ({ sys: { id: c, type: 'Link', linkType: 'TaxonomyConcept' } })) },
        };
        const saved = await ctx.request<{ sys: { id: string; version: number } }>(
          'PUT',
          path,
          body,
          version ? { 'X-Contentful-Version': String(version) } : { 'X-Contentful-Content-Type': contentType },
        );
        toPublish.push(saved);
        return !!version;
      };
      await write(seoId, 'metadata', {
        internalTitle: `SEO · ${a.Title}`.slice(0, 255),
        title: a.Title.slice(0, 60),
        description: (a.Summary ?? '').slice(0, 160),
        searchEngineVisibility: 'follow',
        searchIndex: 'index',
      });
      const existed = await write(
        id,
        'article',
        {
          title: a.Title,
          slug: a.UrlName,
          publishDate: a.LastPublishedDate.slice(0, 10),
          summary: a.Summary ?? a.Title,
          bodyCopy,
          seo: { sys: { type: 'Link', linkType: 'Entry', id: seoId } },
          recordType,
          channels: channels.length ? channels : ['Internal'],
          articleNumber: a.ArticleNumber,
          sfArticleId: a.KnowledgeArticleId,
        },
        tags,
      );
      if (existed) tally.updated++;
      else tally.created++;
    } catch (e) {
      tally.failed++;
      console.log(pc.red(`  ✖ ${a.UrlName}: ${(e as Error).message}`));
    }
  }
  for (let i = 0; i < toPublish.length; i += 200) await bulkPublish(ctx, toPublish.slice(i, i + 200));
  console.log(`\n${tally.created} created, ${tally.updated} updated, ${tally.skipped} skipped, ${tally.failed} failed${o.dry ? ' (dry run)' : ''}`);
}

type CfArticle = {
  sys: { id: string; version: number; publishedVersion?: number };
  fields: Record<string, Record<string, unknown>>;
  metadata?: { concepts?: { sys: { id: string } }[] };
};

async function syncKnowledge(o: { dry?: boolean; bodyField: string; writeBack: boolean; limit?: string }) {
  const sfc = sfConfigFromEnv();
  if (!sfc) throw new Error('Set SF_DOMAIN, SF_CLIENT_ID and SF_CLIENT_SECRET (run `sn create-site`).');
  const sf = await sfConnect(sfc);
  const ctx = connect({ write: o.writeBack && !o.dry });
  const locale = 'en-US';
  const recordTypes = await sf.query<{ Id: string; DeveloperName: string }>(
    "SELECT Id, DeveloperName FROM RecordType WHERE SobjectType = 'Knowledge__kav' AND IsActive = true",
  );
  const rtId = new Map(recordTypes.map((r) => [r.DeveloperName, r.Id]));
  const space = await ctx.request<{ sys: { organization?: { sys: { id: string } } } }>('GET', `/spaces/${ctx.spaceId}`);
  const concepts = new Map((await orgConcepts(ctx, space.sys.organization?.sys.id)).map((c) => [c.sys.id, c.notations ?? []]));
  const res = await ctx.request<{ items: CfArticle[] }>(
    'GET',
    `/spaces/${ctx.spaceId}/environments/${ctx.environmentId}/entries?content_type=article&sys.publishedAt[exists]=true&limit=${Number(o.limit) || 1000}`,
  );
  console.log(`${res.items.length} published articles\n`);
  const f = (a: CfArticle, k: string) => a.fields[k]?.[locale];
  for (const a of res.items) {
    const slug = String(f(a, 'slug'));
    const channels = (f(a, 'channels') as string[] | undefined) ?? ['Public'];
    const record: Record<string, unknown> = {
      Title: String(f(a, 'title')).slice(0, 255),
      UrlName: slug,
      Summary: String(f(a, 'summary') ?? '').slice(0, 1000),
      [o.bodyField]: documentToHtmlString(f(a, 'bodyCopy') as never),
      ...Object.fromEntries(CHANNELS.map((c) => [CHANNEL_TO_SALESFORCE[c], channels.includes(c)])),
    };
    const rt = rtId.get(REVERSE_RECORD_TYPES[String(f(a, 'recordType'))] ?? '');
    console.log(`  ${slug.padEnd(48)} ${channels.join('/')}`);
    if (o.dry) continue;
    try {
      const existing = (await sf.query<{ Id: string; KnowledgeArticleId: string; PublishStatus: string; ArticleNumber: string }>(
        `SELECT Id, KnowledgeArticleId, PublishStatus, ArticleNumber FROM Knowledge__kav WHERE UrlName = ${soql(slug)} AND IsLatestVersion = true LIMIT 1`,
      ))[0];
      let draftId: string;
      if (!existing) {
        draftId = (await sf.request<{ id: string }>('POST', '/sobjects/Knowledge__kav', { ...record, ...(rt && { RecordTypeId: rt }) })).id;
      } else if (existing.PublishStatus === 'Draft') {
        draftId = existing.Id;
        await sf.request('PATCH', `/sobjects/Knowledge__kav/${draftId}`, record);
      } else {
        draftId = (await sf.request<{ id: string }>('POST', '/knowledgeManagement/articleVersions', { articleId: existing.KnowledgeArticleId })).id;
        await sf.request('PATCH', `/sobjects/Knowledge__kav/${draftId}`, record);
      }
      for (const c of a.metadata?.concepts ?? []) {
        for (const n of concepts.get(c.sys.id) ?? []) {
          const [group, name] = n.split('.');
          if (group && name)
            await sf.request('POST', '/sobjects/Knowledge__DataCategorySelection', { ParentId: draftId, DataCategoryGroupName: group, DataCategoryName: name }).catch(() => {});
        }
      }
      await sf.request('PATCH', `/knowledgeManagement/articleVersions/${draftId}`, { publishStatus: 'Online' });
      if (o.writeBack) {
        const v = (await sf.query<{ KnowledgeArticleId: string; ArticleNumber: string }>(`SELECT KnowledgeArticleId, ArticleNumber FROM Knowledge__kav WHERE Id = ${soql(draftId)}`))[0];
        if (v && (f(a, 'sfArticleId') !== v.KnowledgeArticleId || f(a, 'articleNumber') !== v.ArticleNumber)) {
          const path = `/spaces/${ctx.spaceId}/environments/${ctx.environmentId}/entries/${a.sys.id}`;
          const saved = await ctx.request<{ sys: { id: string; version: number } }>(
            'PUT',
            path,
            { fields: { ...a.fields, sfArticleId: { [locale]: v.KnowledgeArticleId }, articleNumber: { [locale]: v.ArticleNumber } }, metadata: a.metadata },
            { 'X-Contentful-Version': String(a.sys.version) },
          );
          // Republish only if it was up to date before (don't publish an editor's pending draft changes).
          if (a.sys.publishedVersion === a.sys.version - 1) await ctx.request('PUT', `${path}/published`, undefined, { 'X-Contentful-Version': String(saved.sys.version) });
        }
      }
    } catch (e) {
      console.log(pc.red(`  ✖ ${slug}: ${(e as Error).message}`));
    }
  }
}

export function registerKnowledge(program: Command) {
  program
    .command('import-knowledge')
    .description('Import Online Salesforce Knowledge articles into Contentful (keeps tables, links and images)')
    .option('--dry', 'list what would be imported')
    .option('--limit <n>', 'only the first n articles')
    .option('--no-images', 'skip copying rich text images to Contentful assets')
    .option('--language <code>', 'Salesforce Knowledge language', 'en_US')
    .action(importKnowledge);
  program
    .command('sync-knowledge')
    .description('Publish Contentful articles to Salesforce Knowledge (one way: Contentful is the source of truth)')
    .option('--dry', 'list what would be synced')
    .option('--limit <n>', 'only the first n articles')
    .option('--body-field <api>', 'Knowledge__kav rich text field that receives the article body', 'Body__c')
    .option('--no-write-back', "don't write ArticleNumber / KnowledgeArticleId back to Contentful")
    .action(syncKnowledge);
}
