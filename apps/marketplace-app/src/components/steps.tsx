/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * The four installer steps. Each one only calls @service-next/setup, the same engine the CLI uses.
 */
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  CopyButton,
  Flex,
  FormControl,
  Heading,
  Note,
  Paragraph,
  Pill,
  Spinner,
  Stack,
  Table,
  Text,
  TextInput,
  TextLink,
} from '@contentful/f36-components';
import { SEARCH_PROVIDERS } from '@service-next/search';
import {
  checkTaxonomyAccess,
  configurePreviews,
  configureRevalidateWebhooks,
  DEFAULT_DEV_URL,
  type DeliveryKeys,
  ensureDeliveryKeys,
  type InstallReport,
  install,
  isCmaError,
  normalizeDomains,
  type PreflightResult,
  type ProgressEvent,
  preflight,
  type SetupContext,
} from '@service-next/setup';
import { useCallback, useMemo, useState } from 'react';
import { REPO_BRANCH, REPO_URL } from '../lib/setup-context';

const TOKEN_URL = 'https://app.contentful.com/account/profile/cma_tokens';

/**
 * Optional, shown once above the steps. Contentful doesn't let apps reach organization-level taxonomy or preview
 * environments (and in some orgs API keys or webhooks), so a content management token, if given, is used only for the
 * requests the App SDK refuses. It lives in this tab's memory and is never saved to the installation.
 */
export function ManagementTokenCard({ token, onToken }: { token: string; onToken: (t: string) => void }) {
  return (
    <Card>
      <Heading as="h2" marginBottom="spacingXs">
        Management token <Badge variant="secondary">Optional</Badge>
      </Heading>
      <Paragraph marginBottom="spacingS">
        Most of the install runs with your Contentful login. Contentful doesn't let apps create{' '}
        <strong>topics (taxonomy)</strong> or <strong>Live Preview environments</strong>, so paste a{' '}
        <TextLink href={TOKEN_URL} target="_blank" rel="noopener noreferrer">
          content management token
        </TextLink>{' '}
        to do those here too. Every step uses it when it needs it. It stays in this tab only and is never saved.
      </Paragraph>
      <FormControl marginBottom="none">
        <TextInput
          type="password"
          value={token}
          onChange={(e) => onToken(e.target.value)}
          placeholder="CFPAT-…"
          aria-label="Content management token"
        />
        {token.trim() && (
          <FormControl.HelpText>Token set. It's used only for requests the app can't make.</FormControl.HelpText>
        )}
      </FormControl>
    </Card>
  );
}

const needsToken = (e: unknown) => isCmaError(e) && e.status === 0;

function NeedsToken({ cli }: { cli: string }) {
  return (
    <Note variant="warning" style={{ marginBottom: 16 }}>
      <Paragraph marginBottom="spacingXs">
        Contentful doesn't let apps make this change. Add a management token at the top of this page and try again, or
        run this from the repository:
      </Paragraph>
      <Flex gap="spacingXs" alignItems="center">
        <code>{cli}</code>
        <CopyButton value={cli} size="small" />
      </Flex>
    </Note>
  );
}

const STATUS_BADGE = {
  ok: <Badge variant="positive">OK</Badge>,
  warn: <Badge variant="warning">Review</Badge>,
  block: <Badge variant="negative">Blocked</Badge>,
} as const;

export function StepHeader({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <Box marginBottom="spacingM">
      <Flex alignItems="center" gap="spacingS">
        <Badge variant={done ? 'positive' : 'secondary'}>{done ? '✓' : n}</Badge>
        <Heading marginBottom="none">{title}</Heading>
      </Flex>
      {children && <Paragraph marginTop="spacingXs">{children}</Paragraph>}
    </Box>
  );
}

// ---- 1. Check the space -----------------------------------------------------------------------------------
export function PreflightStep({
  ctx,
  result,
  onResult,
}: {
  ctx: SetupContext;
  result?: PreflightResult;
  onResult: (r: PreflightResult) => void;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const run = useCallback(async () => {
    setRunning(true);
    setError(undefined);
    try {
      onResult(await preflight(ctx));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }, [ctx, onResult]);
  return (
    <Card>
      <StepHeader n={1} title="Check this space" done={!!result && result.status !== 'block'}>
        Reads the environment <strong>{ctx.environmentId}</strong> and reports conflicts before anything is written.
      </StepHeader>
      {error && (
        <Note variant="negative" style={{ marginBottom: 16 }}>
          {error}
        </Note>
      )}
      {result && (
        <Table style={{ marginBottom: 16 }}>
          <Table.Body>
            {result.checks.map((c) => (
              <Table.Row key={c.id}>
                <Table.Cell style={{ width: 90 }}>{STATUS_BADGE[c.status]}</Table.Cell>
                <Table.Cell style={{ width: 180 }}>
                  <Text fontWeight="fontWeightDemiBold">{c.title}</Text>
                </Table.Cell>
                <Table.Cell>
                  <Text>{c.detail}</Text>
                  {!!c.items?.length && (
                    <Box marginTop="spacingXs">
                      {c.items.map((i) => (
                        <Text key={i} as="div" fontColor="gray600" fontSize="fontSizeS">
                          {i}
                        </Text>
                      ))}
                    </Box>
                  )}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
      <Button variant={result ? 'secondary' : 'primary'} onClick={run} isLoading={running} isDisabled={running}>
        {result ? 'Run checks again' : 'Run checks'}
      </Button>
    </Card>
  );
}

// ---- 2. Install ---------------------------------------------------------------------------------------------
export function InstallStep({
  ctx,
  preflightResult,
  report,
  onReport,
}: {
  ctx: SetupContext;
  preflightResult?: PreflightResult;
  report?: InstallReport;
  onReport: (r: InstallReport) => void;
}) {
  const [sample, setSample] = useState(true);
  const [topics, setTopics] = useState(true);
  const [accepted, setAccepted] = useState(false);
  const [log, setLog] = useState<ProgressEvent[]>([]);
  const [running, setRunning] = useState(false);
  const blocked = !preflightResult || preflightResult.status === 'block';
  const needsAck = preflightResult?.status === 'warn';
  const taxonomy = preflightResult?.taxonomy;
  const appRestricted = !!taxonomy && !taxonomy.ok && !!taxonomy.appRestricted;
  // Org-level taxonomy needs a token in the app; without one, an existing scheme can still be bound.
  const taxonomyAvailable = taxonomy?.ok || appRestricted;
  const run = async () => {
    setRunning(true);
    setLog([]);
    try {
      let pre = preflightResult;
      // A token may have been added since the check ran; with one, the full taxonomy install is possible.
      if (pre && appRestricted) pre = { ...pre, taxonomy: await checkTaxonomyAccess(ctx) };
      const r = await install(
        { ...ctx, log: (e) => setLog((l) => [...l, e]) },
        { preflightResult: pre, acceptWarnings: true, sampleContent: sample, topics: topics && taxonomyAvailable },
      );
      onReport(r);
    } catch (e) {
      const r = (e as Error & { report?: InstallReport }).report;
      onReport(r ?? { ok: false, steps: [{ step: 'contentTypes', status: 'failed', detail: (e as Error).message }] });
    } finally {
      setRunning(false);
    }
  };
  return (
    <Card>
      <StepHeader n={2} title="Install the Knowledge Base" done={report?.ok}>
        23 content types (Salesforce-Knowledge-shaped Article), editor layouts, saved Views (content groups and article
        record types), a topic taxonomy and optional sample content. Safe to re-run: everything is updated in place.
      </StepHeader>
      <Stack flexDirection="column" alignItems="flex-start" spacing="spacingS" marginBottom="spacingM">
        <Checkbox isChecked={sample} onChange={() => setSample((s) => !s)}>
          Add the Brightline Solar sample Knowledge Base (~23 articles across every topic and record type)
        </Checkbox>
        <Checkbox
          isChecked={topics && !!taxonomyAvailable}
          isDisabled={!taxonomyAvailable}
          onChange={() => setTopics((t) => !t)}
        >
          Create the topic taxonomy {taxonomyAvailable ? '' : '(needs an organization admin — skipped)'}
        </Checkbox>
        {appRestricted && topics && (
          <Box style={{ width: '100%' }}>
            <Note variant="neutral">
              Topics are organization-level. With a management token (top of the page) they're created here; without
              one, an existing Service Next topic scheme is bound to Article, or run <code>pnpm sn space taxonomy</code>
              .
            </Note>
          </Box>
        )}
        <FormControl marginBottom="none">
          <FormControl.Label>Search</FormControl.Label>
          <Flex gap="spacingXs" flexWrap="wrap">
            {SEARCH_PROVIDERS.map((p) => (
              <Pill
                key={p.id}
                label={p.status === 'available' ? `${p.label} ✓` : `${p.label} — coming soon`}
                variant={p.status === 'available' ? 'active' : 'idle'}
              />
            ))}
          </Flex>
          <FormControl.HelpText>Search runs on Contentful today; more providers are on the way.</FormControl.HelpText>
        </FormControl>
        {needsAck && (
          <Checkbox isChecked={accepted} onChange={() => setAccepted((a) => !a)}>
            I've reviewed the warnings in step 1
          </Checkbox>
        )}
      </Stack>
      {!!log.length && (
        <Box
          padding="spacingS"
          marginBottom="spacingM"
          style={{
            background: '#f7f9fa',
            borderRadius: 6,
            maxHeight: 220,
            overflowY: 'auto',
            fontFamily: 'monospace',
            fontSize: 12,
          }}
        >
          {log.map((e, i) => (
            <div key={`${e.step}-${i}`}>
              {e.status === 'error' ? '✖' : e.status === 'done' ? '✔' : e.status === 'skip' ? '↷' : '·'} {e.step}:{' '}
              {e.message}
            </div>
          ))}
        </Box>
      )}
      {report && !report.ok && (
        <Note variant="negative" style={{ marginBottom: 16 }}>
          {report.steps.find((s) => s.status === 'failed')?.detail ?? 'Install failed.'}
        </Note>
      )}
      <Button
        variant="primary"
        onClick={run}
        isLoading={running}
        isDisabled={running || blocked || (needsAck && !accepted)}
      >
        {report?.ok ? 'Install again' : 'Install'}
      </Button>
      {blocked && (
        <Text marginLeft="spacingS" fontColor="gray600">
          Run the checks first{preflightResult?.status === 'block' ? ' and fix the blocking issues' : ''}.
        </Text>
      )}
    </Card>
  );
}

// ---- 3. Get the code ---------------------------------------------------------------------------------------
export function GetCodeStep({
  ctx,
  previewSecret,
  webhookSecret,
  siteUrl,
}: {
  ctx: SetupContext;
  previewSecret: string;
  webhookSecret: string;
  siteUrl: string;
}) {
  const [keys, setKeys] = useState<DeliveryKeys>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [showToken, setShowToken] = useState(false);
  const clone = `git clone ${REPO_URL}.git my-knowledge-base`;
  const setup = 'cd my-knowledge-base && pnpm install && pnpm create-site';
  const env = useMemo(
    () =>
      [
        `CONTENTFUL_SPACE_ID=${ctx.spaceId}`,
        `CONTENTFUL_ENVIRONMENT=${ctx.environmentId}`,
        `CONTENTFUL_DELIVERY_TOKEN=${keys?.deliveryToken ?? '<create keys below>'}`,
        `CONTENTFUL_PREVIEW_TOKEN=${keys?.previewToken ?? '<create keys below>'}`,
        `CONTENTFUL_PREVIEW_SECRET=${previewSecret}`,
        `CONTENTFUL_WEBHOOK_SECRET=${webhookSecret}`,
        `PUBLIC__app__siteUrl=${siteUrl}`,
      ].join('\n'),
    [ctx, keys, previewSecret, webhookSecret, siteUrl],
  );
  const createKeys = async () => {
    setLoading(true);
    setError(undefined);
    try {
      setKeys(await ensureDeliveryKeys(ctx));
      setShowToken(false);
    } catch (e) {
      setError((e as Error).message);
      if (needsToken(e)) setShowToken(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <Card>
      <StepHeader n={3} title="Get the code">
        Service Next is an open-source React Router + shadcn/ui site. Clone or download it, then run{' '}
        <code>pnpm create-site</code> — it detects this installation and reuses its settings.
      </StepHeader>
      <Stack flexDirection="column" alignItems="stretch" spacing="spacingS">
        <CommandRow label="1. Clone the repository" value={clone} />
        <CommandRow label="2. Install and connect it to this space" value={setup} />
        <Flex gap="spacingM">
          <TextLink
            href={`${REPO_URL}/archive/refs/heads/${REPO_BRANCH}.zip`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Download ZIP
          </TextLink>
          <TextLink href={REPO_URL} target="_blank" rel="noopener noreferrer">
            View on GitHub
          </TextLink>
          <TextLink
            href={`https://app.contentful.com/account/profile/cma_tokens`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Create a personal access token (for create-site)
          </TextLink>
        </Flex>
        <FormControl marginBottom="none">
          <FormControl.Label>.env for the site</FormControl.Label>
          <Box style={{ position: 'relative' }}>
            <pre
              style={{
                background: '#f7f9fa',
                padding: 12,
                borderRadius: 6,
                fontSize: 12,
                margin: 0,
                overflowX: 'auto',
              }}
            >
              {env}
            </pre>
            <Box style={{ position: 'absolute', top: 8, right: 8 }}>
              <CopyButton value={env} tooltipText="Copy .env" />
            </Box>
          </Box>
          <FormControl.HelpText>
            Contains secrets — paste it into the site's .env file, never commit it.
          </FormControl.HelpText>
        </FormControl>
        {error && !showToken && <Note variant="negative">{error}</Note>}
        {showToken && <NeedsToken cli="pnpm create-site" />}
        <Box>
          <Button variant="secondary" onClick={createKeys} isLoading={loading} isDisabled={loading || !!keys}>
            {keys ? `API key "${keys.name}" ready` : 'Create site API keys (delivery + preview)'}
          </Button>
        </Box>
      </Stack>
    </Card>
  );
}

function CommandRow({ label, value }: { label: string; value: string }) {
  return (
    <FormControl marginBottom="none">
      <FormControl.Label>{label}</FormControl.Label>
      <Flex gap="spacingXs">
        <TextInput value={value} isReadOnly style={{ fontFamily: 'monospace' }} />
        <CopyButton value={value} />
      </Flex>
    </FormControl>
  );
}

// ---- 4. Domains + Live Preview -----------------------------------------------------------------------------
export function DomainsStep({
  ctx,
  domains,
  onDomains,
  previewSecret,
  webhookSecret,
}: {
  ctx: SetupContext;
  domains: string[];
  onDomains: (d: string[]) => void;
  previewSecret: string;
  webhookSecret: string;
}) {
  const [input, setInput] = useState(domains.join(', '));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string>();
  const [error, setError] = useState<string>();
  const [showToken, setShowToken] = useState(false);
  const parsed = useMemo(() => {
    try {
      return { list: normalizeDomains(input), error: undefined };
    } catch (e) {
      return { list: [] as string[], error: (e as Error).message };
    }
  }, [input]);
  const generate = async () => {
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      const previews = await configurePreviews(ctx, { domains: parsed.list, secret: previewSecret });
      const hooks = await configureRevalidateWebhooks(ctx, { domains: parsed.list, secret: webhookSecret });
      onDomains(parsed.list);
      setShowToken(false);
      setResult(
        `Live Preview ${previews.map((p) => `${p.action} for ${p.origin}`).join(', ')}.` +
          (hooks.length
            ? ` Publish webhooks: ${hooks.map((h) => h.origin).join(', ')}.`
            : ' (No webhooks for localhost — Contentful cannot reach it.)'),
      );
    } catch (e) {
      setError((e as Error).message);
      if (needsToken(e)) setShowToken(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <StepHeader n={4} title="Site domains and Live Preview" done={!!result}>
        Where the site runs. Each domain gets a Live Preview environment (every content type opens the right page) and
        public domains get a publish webhook that refreshes the site's cache.
      </StepHeader>
      <FormControl isInvalid={!!parsed.error}>
        <FormControl.Label>Domains</FormControl.Label>
        <TextInput
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`${DEFAULT_DEV_URL}, https://help.example.com`}
        />
        <FormControl.HelpText>
          Comma separated. Leave empty to use the dev URL ({DEFAULT_DEV_URL}). <code>localhost:3000</code> and{' '}
          <code>kb.example.com</code> work — the scheme is added for you.
        </FormControl.HelpText>
        {parsed.error && <FormControl.ValidationMessage>{parsed.error}</FormControl.ValidationMessage>}
      </FormControl>
      <Flex gap="spacingXs" flexWrap="wrap" marginBottom="spacingM">
        {parsed.list.map((d) => (
          <Pill key={d} label={d} />
        ))}
      </Flex>
      {error && !showToken && (
        <Note variant="negative" style={{ marginBottom: 16 }}>
          {error}
        </Note>
      )}
      {showToken && (
        <NeedsToken cli={`pnpm sn space previews --domains ${parsed.list.join(',')} --secret ${previewSecret}`} />
      )}
      {result && (
        <Note variant="positive" style={{ marginBottom: 16 }}>
          {result} Click Save in the top right to keep these settings.
        </Note>
      )}
      <Button variant="primary" onClick={generate} isLoading={busy} isDisabled={busy || !!parsed.error}>
        Generate Live Preview
      </Button>
      {busy && <Spinner style={{ marginLeft: 8 }} />}
    </Card>
  );
}
