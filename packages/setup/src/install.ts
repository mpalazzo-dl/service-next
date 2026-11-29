/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { pushContentModel } from './content-types';
import { emit, type SetupContext } from './context';
import { type PreflightResult, preflight } from './preflight';
import { installSampleContent } from './seed';
import { bindSchemeToArticle, installTaxonomy } from './taxonomy';
import { installViews } from './views';

export type InstallOptions = {
  /** Install the starter topic scheme (needs org admin). Default true; skipped automatically if preflight says no. */
  topics?: boolean;
  /** Create the Service Next saved Views. Default true. */
  views?: boolean;
  /** Seed the Brightline Solar sample Knowledge Base. Default true. */
  sampleContent?: boolean;
  /** Re-run preflight even if a result is passed. */
  preflightResult?: PreflightResult;
  /** Continue past preflight warnings (blocks always stop the install). */
  acceptWarnings?: boolean;
};

export type InstallStep = 'preflight' | 'contentTypes' | 'taxonomy' | 'views' | 'sample';
export type InstallReport = {
  ok: boolean;
  steps: { step: InstallStep; status: 'done' | 'skipped' | 'failed'; detail: string }[];
};

/**
 * Install Service Next into a space environment: content types + editor interfaces → topics → Views → sample
 * content. Every step upserts by stable id, so running it again resumes or updates instead of duplicating.
 * Live Preview and webhooks are configured separately (`configurePreviews`) once the site's domains are known.
 */
export async function install(ctx: SetupContext, opts: InstallOptions = {}): Promise<InstallReport> {
  const report: InstallReport = { ok: true, steps: [] };
  const step = async (name: InstallStep, title: string, run: () => Promise<string>) => {
    emit(ctx, name, 'start', title);
    try {
      const detail = await run();
      report.steps.push({ step: name, status: 'done', detail });
      emit(ctx, name, 'done', detail);
    } catch (e) {
      report.ok = false;
      const detail = (e as Error).message;
      report.steps.push({ step: name, status: 'failed', detail });
      emit(ctx, name, 'error', detail);
      throw Object.assign(e as Error, { report });
    }
  };
  const skip = (name: InstallStep, detail: string) => {
    report.steps.push({ step: name, status: 'skipped', detail });
    emit(ctx, name, 'skip', detail);
  };

  const pre = opts.preflightResult ?? (await preflight(ctx));
  ctx.defaultLocale ??= pre.defaultLocale;
  if (pre.status === 'block') {
    const reasons = pre.checks.filter((c) => c.status === 'block').map((c) => c.detail);
    report.ok = false;
    report.steps.push({ step: 'preflight', status: 'failed', detail: reasons.join(' ') });
    emit(ctx, 'preflight', 'error', reasons.join(' '));
    return report;
  }
  if (pre.status === 'warn' && !opts.acceptWarnings) {
    report.ok = false;
    report.steps.push({
      step: 'preflight',
      status: 'failed',
      detail: 'Preflight has warnings; review and accept them to continue.',
    });
    return report;
  }
  report.steps.push({ step: 'preflight', status: 'done', detail: pre.status });

  await step('contentTypes', 'Installing content types', async () => {
    const res = Object.values(await pushContentModel(ctx));
    const n = (s: string) => res.filter((r) => r === s).length;
    return `${n('created')} created, ${n('updated')} updated, ${n('unchanged')} unchanged`;
  });

  const taxonomyOk = pre.taxonomy?.ok && (pre.taxonomy.schemeExists || pre.taxonomy.schemeCount < pre.taxonomy.limit);
  let topicsInstalled = false;
  if (opts.topics === false) skip('taxonomy', 'Topics not requested.');
  else if (pre.taxonomy && !pre.taxonomy.ok && pre.taxonomy.appRestricted) {
    // Apps can't read or write org-level taxonomy, but binding is a content type change. If the scheme already
    // exists (created earlier by the CLI or another install in this org), bind it; otherwise skip.
    try {
      emit(ctx, 'taxonomy', 'start', 'Binding the existing topic scheme');
      await bindSchemeToArticle(ctx);
      topicsInstalled = true;
      report.steps.push({
        step: 'taxonomy',
        status: 'done',
        detail: 'Existing topic scheme bound to Article. Run `pnpm sn space taxonomy` to update its concepts.',
      });
      emit(ctx, 'taxonomy', 'done', 'Existing topic scheme bound to Article.');
    } catch {
      skip(
        'taxonomy',
        'The topic scheme does not exist in this organization yet, and apps cannot create it. Paste a management token in step 2 or run `pnpm sn space taxonomy`.',
      );
    }
  } else if (!taxonomyOk)
    skip('taxonomy', pre.checks.find((c) => c.id === 'taxonomy')?.detail ?? 'No taxonomy access.');
  else {
    await step('taxonomy', 'Creating topics', async () => {
      await installTaxonomy(ctx, { locale: ctx.defaultLocale });
      topicsInstalled = true;
      return 'Topic scheme created and bound to Article.';
    });
  }

  if (opts.views === false) skip('views', 'Views not requested.');
  else await step('views', 'Saving Views', async () => (await installViews(ctx), 'Views saved.'));

  if (opts.sampleContent === false) skip('sample', 'Sample content not requested.');
  else {
    await step('sample', 'Adding sample content', async () => {
      const c = await installSampleContent(ctx, { withTopics: topicsInstalled });
      return `${c.created} created, ${c.updated} updated, ${c.skipped} already present`;
    });
  }
  return report;
}
