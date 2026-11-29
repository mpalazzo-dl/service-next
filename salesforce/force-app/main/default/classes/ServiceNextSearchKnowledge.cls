/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Agentforce action: search the Service Next help center (Contentful) for articles that answer a question.
 */
public with sharing class ServiceNextSearchKnowledge {
    public class Request {
        @InvocableVariable(label='Query' description='The customer question or keywords to search for' required=true)
        public String query;
        @InvocableVariable(label='Channel' description='Audience: Public (default), Customer, Partner or Internal')
        public String channel;
    }

    public class Response {
        @InvocableVariable(label='Knowledge Context' description='Matching articles as Markdown, each with a Source URL to cite')
        public String answerContext;
        @InvocableVariable(label='Result Count')
        public Integer resultCount;
    }

    @InvocableMethod(
        label='Search Knowledge (Service Next)'
        description='Finds help center articles that answer a customer question. Returns article content and URLs to cite.'
        category='Service Next'
    )
    public static List<Response> search(List<Request> requests) {
        List<Response> out = new List<Response>();
        for (Request r : requests) {
            Response res = new Response();
            Map<String, Object> body = ServiceNextApi.get(
                '/api/agent/search?limit=5&q=' + EncodingUtil.urlEncode(r.query, 'UTF-8') +
                '&channel=' + EncodingUtil.urlEncode(ServiceNextApi.channelParam(r.channel), 'UTF-8')
            );
            List<Object> results = body == null ? new List<Object>() : (List<Object>) body.get('results');
            res.resultCount = results.size();
            if (results.isEmpty()) {
                res.answerContext = 'No help center articles matched "' + r.query + '". Offer to create a case or connect the customer with an agent.';
            } else {
                List<String> parts = new List<String>();
                for (Object o : results) {
                    parts.add(ServiceNextApi.formatArticle((Map<String, Object>) o));
                }
                res.answerContext = String.join(parts, '\n---\n');
            }
            out.add(res);
        }
        return out;
    }
}
