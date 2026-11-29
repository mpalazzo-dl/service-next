/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * POST /api/mcp — a minimal stateless MCP server (Streamable HTTP transport, JSON responses) exposing the same two
 * tools as the REST endpoints, for Agentforce's MCP client or any other MCP host. Auth: `Authorization: Bearer <key>`
 * or `x-service-next-key`.
 */
import { checkAgentKey, getKnowledgeArticle, parseChannels, searchKnowledge } from '@/lib/agent/knowledge.server';
import type { Route } from './+types/api.mcp';

const PROTOCOL = '2025-06-18';

const TOOLS = [
  {
    name: 'search_knowledge',
    description: 'Search help center articles. Returns ranked articles (with Markdown content for the top hits) and URLs to cite.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: "The customer's question or keywords" },
        channel: { type: 'string', enum: ['Public', 'Customer', 'Partner', 'Internal'], default: 'Public' },
        limit: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_article',
    description: 'Get the full Markdown content of one article by id (from search_knowledge).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, channel: { type: 'string', enum: ['Public', 'Customer', 'Partner', 'Internal'], default: 'Public' } },
      required: ['id'],
    },
  },
];

type RpcRequest = { jsonrpc: '2.0'; id?: string | number; method: string; params?: Record<string, unknown> };
const ok = (id: RpcRequest['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const fail = (id: RpcRequest['id'], code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function handle(msg: RpcRequest) {
  switch (msg.method) {
    case 'initialize':
      return ok(msg.id, {
        protocolVersion: PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'service-next-knowledge', version: '1.0.0' },
        instructions: 'Use search_knowledge to answer support questions from the help center. Cite article URLs.',
      });
    case 'ping':
      return ok(msg.id, {});
    case 'tools/list':
      return ok(msg.id, { tools: TOOLS });
    case 'tools/call': {
      const name = msg.params?.name as string;
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      const channels = parseChannels(typeof args.channel === 'string' ? args.channel : null);
      if (name === 'search_knowledge') {
        const query = String(args.query ?? '').slice(0, 300);
        if (!query) return fail(msg.id, -32602, 'query is required');
        const r = await searchKnowledge(query, { channels, limit: Math.min(10, Number(args.limit) || 5), withContent: 3 });
        return ok(msg.id, { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r });
      }
      if (name === 'get_article') {
        const a = await getKnowledgeArticle(String(args.id ?? ''), channels);
        if (!a) return ok(msg.id, { content: [{ type: 'text', text: 'Article not found.' }], isError: true });
        return ok(msg.id, { content: [{ type: 'text', text: `# ${a.title}\n\n${a.content}\n\nSource: ${a.url}` }], structuredContent: a });
      }
      return fail(msg.id, -32602, `Unknown tool: ${name}`);
    }
    default:
      return fail(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function action({ request }: Route.ActionArgs) {
  const denied = checkAgentKey(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as RpcRequest | RpcRequest[] | null;
  if (!body) return Response.json(fail(undefined, -32700, 'Parse error'), { status: 400 });
  const messages = Array.isArray(body) ? body : [body];
  const responses = (await Promise.all(messages.map((m) => (m.id === undefined ? null : handle(m))))).filter(Boolean);
  // Notifications only (e.g. notifications/initialized) → 202 with no body.
  if (!responses.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? responses : responses[0], { headers: { 'MCP-Protocol-Version': PROTOCOL } });
}

/** This server doesn't offer an SSE stream. */
export const loader = () => new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
