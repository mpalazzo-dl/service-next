/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
import { data } from 'react-router';
import { rateLimit, tooMany } from '@/lib/rate-limit.server';
import { requestContext } from '@/lib/request.server';
import { isFeedbackTallyConfigured, tallyVote } from '@/lib/contentful/feedback.server';
import { isSalesforceConfigured } from '@/lib/env.server';
import { recordSignal } from '@/lib/salesforce/signals.server';
import type { Route } from './+types/action.article-feedback';

/**
 * Article votes and comments. A vote adds to the article's `articleFeedback` tally (when CONTENTFUL_FEEDBACK_TOKEN is
 * set) and becomes a Salesforce Knowledge_Signal__c (when Salesforce is configured). Comments go to Salesforce only.
 * Validated, rate limited per client, and one vote per article per browser (cookie).
 */
export async function action({ request }: Route.ActionArgs) {
  if (!rateLimit(request, 'feedback', 10)) throw tooMany();
  const form = await request.formData();
  const articleId = String(form.get('articleId') ?? '');
  const vote = form.get('vote');
  const step = form.get('step') === 'comment' ? 'comment' : 'vote';
  if (!/^[\w.-]{1,64}$/.test(articleId) || (vote !== 'up' && vote !== 'down')) {
    return data({ ok: false, step, error: 'Invalid feedback' }, { status: 400 });
  }
  const comment = String(form.get('comment') ?? '').trim().slice(0, 1000);
  if (step === 'comment' && !comment) return { ok: true, step };
  const ctx = requestContext(request);
  const voted = votedIds(request);
  if (step === 'vote' && voted.includes(articleId)) return { ok: true, step };
  try {
    if (step === 'vote' && isFeedbackTallyConfigured()) {
      const tally = await tallyVote(articleId, vote);
      if (!tally) return data({ ok: false, step, error: 'Unknown article' }, { status: 404 });
    }
    if (!isSalesforceConfigured()) return voteResponse(step, voted, articleId);
    await recordSignal({
      type: step === 'comment' ? 'Comment' : 'Vote',
      articleId,
      articleNumber: String(form.get('articleNumber') ?? '') || undefined,
      articleTitle: String(form.get('title') ?? '') || undefined,
      vote: vote === 'up' ? 'Up' : 'Down',
      comment: comment || undefined,
      url: request.headers.get('referer') ?? undefined,
      channel: ctx.channels.join(';'),
    });
    return voteResponse(step, voted, articleId);
  } catch (e) {
    console.error('[feedback]', (e as Error).message);
    return data({ ok: false, step, error: 'Could not save feedback' }, { status: 502 });
  }
}

const VOTED_COOKIE = 'sn_voted';

function votedIds(request: Request): string[] {
  const m = request.headers.get('cookie')?.match(/(?:^|;\s*)sn_voted=([^;]*)/);
  return m ? decodeURIComponent(m[1]).split('.').filter(Boolean) : [];
}

/** Remember the vote so a reload doesn't count it twice (a convenience guard; the rate limit is the real one). */
function voteResponse(step: 'vote' | 'comment', voted: string[], articleId: string) {
  if (step !== 'vote') return { ok: true, step };
  const ids = [...voted.filter((id) => id !== articleId), articleId].slice(-100).join('.');
  return data(
    { ok: true, step },
    { headers: { 'Set-Cookie': `${VOTED_COOKIE}=${encodeURIComponent(ids)}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly` } },
  );
}
