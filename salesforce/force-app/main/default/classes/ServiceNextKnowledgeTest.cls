/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 */
@IsTest
private class ServiceNextKnowledgeTest {
    private class Mock implements HttpCalloutMock {
        Integer status;
        String body;
        Mock(Integer status, String body) {
            this.status = status;
            this.body = body;
        }
        public HttpResponse respond(HttpRequest req) {
            System.assert(req.getEndpoint().startsWith('callout:Service_Next/api/agent/'), req.getEndpoint());
            HttpResponse res = new HttpResponse();
            res.setStatusCode(status);
            res.setBody(body);
            return res;
        }
    }

    private static final String ARTICLE =
        '{"id":"a1","articleNumber":"KB-1","title":"Reset your password","url":"https://kb.example.com/articles/reset",' +
        '"recordType":"How To","summary":"How to reset it.","content":"1. Tap **Forgot password**"}';

    @IsTest
    static void searchFormatsResults() {
        Test.setMock(HttpCalloutMock.class, new Mock(200, '{"query":"reset","total":1,"results":[' + ARTICLE + ']}'));
        ServiceNextSearchKnowledge.Request r = new ServiceNextSearchKnowledge.Request();
        r.query = 'reset password';
        Test.startTest();
        List<ServiceNextSearchKnowledge.Response> res = ServiceNextSearchKnowledge.search(new List<ServiceNextSearchKnowledge.Request>{ r });
        Test.stopTest();
        System.assertEquals(1, res[0].resultCount);
        System.assert(res[0].answerContext.contains('Source: https://kb.example.com/articles/reset'));
    }

    @IsTest
    static void searchHandlesNoResults() {
        Test.setMock(HttpCalloutMock.class, new Mock(200, '{"query":"x","total":0,"results":[]}'));
        ServiceNextSearchKnowledge.Request r = new ServiceNextSearchKnowledge.Request();
        r.query = 'nothing';
        r.channel = 'Customer';
        List<ServiceNextSearchKnowledge.Response> res = ServiceNextSearchKnowledge.search(new List<ServiceNextSearchKnowledge.Request>{ r });
        System.assertEquals(0, res[0].resultCount);
        System.assert(res[0].answerContext.contains('No help center articles'));
    }

    @IsTest
    static void getArticleAndNotFound() {
        Test.setMock(HttpCalloutMock.class, new Mock(200, ARTICLE));
        ServiceNextGetArticle.Request r = new ServiceNextGetArticle.Request();
        r.articleId = 'a1';
        System.assert(ServiceNextGetArticle.getArticle(new List<ServiceNextGetArticle.Request>{ r })[0].article.contains('Reset your password'));
        Test.setMock(HttpCalloutMock.class, new Mock(404, '{"error":"Not found"}'));
        System.assert(ServiceNextGetArticle.getArticle(new List<ServiceNextGetArticle.Request>{ r })[0].article.contains('not found'));
    }

    @IsTest
    static void errorsSurface() {
        Test.setMock(HttpCalloutMock.class, new Mock(503, '{"error":"off"}'));
        ServiceNextSearchKnowledge.Request r = new ServiceNextSearchKnowledge.Request();
        r.query = 'x';
        try {
            ServiceNextSearchKnowledge.search(new List<ServiceNextSearchKnowledge.Request>{ r });
            System.assert(false, 'expected exception');
        } catch (ServiceNextApi.ServiceNextException e) {
            System.assert(e.getMessage().contains('503'));
        }
    }
}
