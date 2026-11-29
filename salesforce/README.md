# Service Next: Salesforce metadata

This is the Service Cloud side of Service Next. It includes:
- **Knowledge signals**: the `Knowledge_Signal__c` object.
- **Case deflection fields**: `Viewed_Articles__c` and `Deflection_Query__c` on Case.
- **Agentforce grounding**: Agentforce actions, and a topic that calls the site's knowledge API through a Named Credential.
- **Reporting**: a starter "Knowledge Content Gaps" report.

Search and grounding run on the site's own search provider (Contentful today). **Data360 is not used as a vector store.**

## Deploy

```bash
sf org login web -a my-org
cd salesforce
sf project deploy start --source-dir force-app -o my-org
```

`pnpm create-site` can run this deploy for you, and it fills in the Named Credential URL first. If you deploy by hand, set the URL yourself (step 1 below).

## After you deploy

1. **Named Credential URL.** In Setup, go to Named Credentials and open **Service Next**. Set the URL to the site's public URL.
   - Agentforce calls the site from Salesforce, so `localhost` won't work.
   - For local testing, use a tunnel such as `cloudflared tunnel --url http://localhost:3000`.
2. **The API key.** In Setup, go to Named Credentials → External Credentials → **Service Next** → Principals → `ServiceNextPrincipal` → Authentication Parameters.
   - Add a parameter named `ApiKey`.
   - Set its value to `SERVICE_NEXT_AGENT_API_KEY` from the site's `.env`.
   - Salesforce sends it as the `x-service-next-key` header on every call.
3. **Permission sets.**
   - Assign **Service Next Integration** to the "Run As" user of the site's External Client App. This user creates Cases and signals.
   - Assign **Service Next Agent** to the Agentforce Service Agent's user, and to any admins who test in Agent Builder.
4. **Agent Builder.**
   - Add the **Service Next Knowledge** topic to your Service Agent. It contains the actions *Search Knowledge (Service Next)* and *Get Knowledge Article (Service Next)*.
   - Activate the agent.
5. **Enhanced Chat (optional).**
   - Create a Messaging for In-App and Web deployment and route it to the Service Agent. Omni-Channel handles the handoff to a human.
   - Put its code-snippet values in the site's `.env` (`PUBLIC__app__chat__*`). The site then uses Enhanced Chat in place of its built-in assistant.

## External Client App for the site

The site talks to Salesforce server to server, using the **Client Credentials** flow:

- **OAuth scopes:** `api` and `refresh_token`.
- **Flow:** enable the Client Credentials Flow and set **Run As** to an integration user that has **Service Next Integration**.
- **Site `.env`:** copy the consumer key and secret into `SF_CLIENT_ID` and `SF_CLIENT_SECRET`, and set `SF_DOMAIN` to your My Domain URL.

Customer login ("My cases") is optional and uses a **second** External Client App on your Experience Cloud site:

- **Flow:** authorization code with PKCE.
- **Callback URL:** `https://<site>/auth/callback`.
- **Scopes:** `openid`, `profile` and `email`.

## What's in here

| Path | Purpose |
|---|---|
| `objects/Knowledge_Signal__c` | Votes, comments, deflections and no-result searches from the site |
| `objects/Case/fields` | Fields the site sets when it creates a Case |
| `externalCredentials`, `namedCredentials` | Callouts to the site, with the API key sent as a custom header |
| `classes/ServiceNext*` | Invocable actions that call `/api/agent/search` and `/api/agent/articles/{id}`, with tests |
| `genAiFunctions`, `genAiPlugins` | The Agentforce actions and the topic, with its grounding and citation instructions |
| `permissionsets` | Access for the integration user and for the agent |
| `reportTypes`, `reports` | The Knowledge Content Gaps report |

The site also serves an OpenAPI 3.0 spec at `/api/agent/openapi.json`. You can register it under **Setup → External Services** if you'd rather call the API from Flow. MCP clients can use `/api/mcp`.

> The Agentforce metadata types (`GenAiFunction` and `GenAiPlugin`) change between releases. Validate against your org's API version first: `sf project deploy validate --source-dir force-app -o my-org`.
