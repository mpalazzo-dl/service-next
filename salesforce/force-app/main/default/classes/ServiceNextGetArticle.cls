/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Agentforce action: full content of one Service Next article (by the id from Search Knowledge).
 */
public with sharing class ServiceNextGetArticle {
    public class Request {
        @InvocableVariable(label='Article ID' description='The article id returned by Search Knowledge' required=true)
        public String articleId;
        @InvocableVariable(label='Channel' description='Audience: Public (default), Customer, Partner or Internal')
        public String channel;
    }

    public class Response {
        @InvocableVariable(label='Article' description='The article as Markdown with its Source URL')
        public String article;
    }

    @InvocableMethod(
        label='Get Knowledge Article (Service Next)'
        description='Returns the full content of one help center article, including step-by-step instructions.'
        category='Service Next'
    )
    public static List<Response> getArticle(List<Request> requests) {
        List<Response> out = new List<Response>();
        for (Request r : requests) {
            Response res = new Response();
            Map<String, Object> a = ServiceNextApi.get(
                '/api/agent/articles/' + EncodingUtil.urlEncode(r.articleId, 'UTF-8') +
                '?channel=' + EncodingUtil.urlEncode(ServiceNextApi.channelParam(r.channel), 'UTF-8')
            );
            res.article = a == null ? 'Article not found or not available for this audience.' : ServiceNextApi.formatArticle(a);
            out.add(res);
        }
        return out;
    }
}
