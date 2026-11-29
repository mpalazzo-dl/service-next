/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * Calls the Service Next knowledge API through the Service_Next Named Credential (which adds the
 * x-service-next-key header). Results are formatted as Markdown context for the Agentforce planner.
 */
public with sharing class ServiceNextApi {
    public class ServiceNextException extends Exception {}

    public static Map<String, Object> get(String path) {
        HttpRequest req = new HttpRequest();
        req.setEndpoint('callout:Service_Next' + path);
        req.setMethod('GET');
        req.setHeader('Accept', 'application/json');
        req.setTimeout(20000);
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() == 404) {
            return null;
        }
        if (res.getStatusCode() >= 300) {
            throw new ServiceNextException('Service Next returned ' + res.getStatusCode() + ': ' + res.getBody().left(300));
        }
        return (Map<String, Object>) JSON.deserializeUntyped(res.getBody());
    }

    public static String channelParam(String channel) {
        return String.isBlank(channel) ? 'Public' : channel;
    }

    /** One article as a Markdown section the agent can quote and cite. */
    public static String formatArticle(Map<String, Object> a) {
        String out = '## ' + (String) a.get('title') + '\n';
        out += 'Source: ' + (String) a.get('url');
        if (a.get('articleNumber') != null) {
            out += ' (' + (String) a.get('articleNumber') + ')';
        }
        out += '\nType: ' + (String) a.get('recordType') + '\n';
        if (a.get('summary') != null) {
            out += 'Summary: ' + (String) a.get('summary') + '\n';
        }
        String content = (String) a.get('content');
        if (String.isNotBlank(content)) {
            out += '\n' + content + '\n';
        }
        return out;
    }
}
