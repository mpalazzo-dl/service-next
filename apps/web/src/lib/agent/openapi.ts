/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * OpenAPI 3.0 spec for the agent endpoints, shaped for Salesforce External Services (3.0, JSON, operationIds,
 * named object schemas, no oneOf). Register it in Setup → External Services, or deploy salesforce/ which does.
 */
export function agentOpenApi(serverUrl: string) {
  const article = {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Contentful entry id' },
      articleNumber: { type: 'string', description: 'Salesforce-style article number, when set' },
      title: { type: 'string' },
      url: { type: 'string', description: 'Public URL to cite' },
      recordType: { type: 'string', description: 'FAQ, How To, News, Technical Doc or Troubleshooting' },
      summary: { type: 'string' },
      topics: { type: 'array', items: { type: 'string' } },
      content: { type: 'string', description: 'Article body as Markdown' },
    },
  };
  return {
    openapi: '3.0.3',
    info: {
      title: 'Service Next Knowledge',
      version: '1.0.0',
      description: 'Knowledge articles from the Service Next help center (Contentful), for grounding Agentforce.',
    },
    servers: [{ url: serverUrl }],
    paths: {
      '/api/agent/search': {
        get: {
          operationId: 'searchKnowledge',
          summary: 'Search knowledge articles',
          description:
            'Find help articles that answer a customer question. Returns ranked articles with Markdown content for the top results. Always cite the url.',
          parameters: [
            { name: 'q', in: 'query', required: true, description: "The customer's question or keywords", schema: { type: 'string' } },
            {
              name: 'channel',
              in: 'query',
              required: false,
              description: 'Audience: Public (default), Customer, Partner or Internal',
              schema: { type: 'string' },
            },
            { name: 'limit', in: 'query', required: false, description: 'Max results, 1-10 (default 5)', schema: { type: 'integer' } },
          ],
          responses: {
            '200': {
              description: 'Search results',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/SearchResponse' } } },
            },
          },
        },
      },
      '/api/agent/articles/{id}': {
        get: {
          operationId: 'getKnowledgeArticle',
          summary: 'Get one knowledge article',
          description: 'Full Markdown content of one article, by the id returned from searchKnowledge.',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'channel', in: 'query', required: false, schema: { type: 'string' } },
          ],
          responses: {
            '200': { description: 'The article', content: { 'application/json': { schema: { $ref: '#/components/schemas/Article' } } } },
          },
        },
      },
    },
    components: {
      schemas: {
        Article: article,
        SearchResult: { ...article, properties: { ...article.properties, score: { type: 'number' } } },
        SearchResponse: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            total: { type: 'integer' },
            results: { type: 'array', items: { $ref: '#/components/schemas/SearchResult' } },
          },
        },
      },
      securitySchemes: { serviceNextKey: { type: 'apiKey', in: 'header', name: 'x-service-next-key' } },
    },
    security: [{ serviceNextKey: [] }],
  };
}
