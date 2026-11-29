# Service Next

**Service Next is a turnkey Knowledge Base for Salesforce Service Cloud, built on Contentful.** It does for Service Cloud what Storefront Next does for B2C Commerce. It's open source, and it installs in one click from the Contentful Marketplace. From there you customize it: it's React Router 7, Vite, Tailwind 4 and shadcn/ui, following the Storefront Next conventions.

| | |
|---|---|
| `apps/web` | The help center: search, topic browsing, nested articles, Live Preview, contact support with case deflection, My Cases, and an assistant or Enhanced Chat. It also serves the **Agentforce grounding API** (`/api/agent/*`, `/api/mcp`). |
| `apps/marketplace-app` | The Contentful app. It checks the space, installs the model, Views and topics, links the code, then sets up the domains and Live Preview. On Article it adds a "Was this article helpful?" sidebar with the vote tally. |
| `packages/setup` | The install engine shared by the app and the CLI: content model, preflight, installer, Views, taxonomy, previews, webhooks, sample content and API keys. |
| `packages/cli` | `sn` / `create-site` / `create-service-next`: guided setup, model push and diff, Salesforce Knowledge import and sync, and `doctor`. |
| `packages/search` | Pluggable search. Contentful works today. Algolia and vector providers are planned and listed as "coming soon". |
| `salesforce/` | SFDX metadata: the Knowledge signal object, Case deflection fields, Named Credential, Agentforce actions and topic, and a content-gaps report. |

## Quick start

There are two ways to set it up.

**Option A: start from the Contentful Marketplace**
1. Install **Service Next** from the Contentful Marketplace into a sandbox environment.
2. Go through the four steps: *Check space*, *Install*, *Get the code*, and *Domains & Live Preview*.
3. Clone the repo and run `pnpm install && pnpm create-site`. It finds the app installation and reuses its settings.

**Option B: start from the code**

```bash
git clone https://github.com/mpalazzo-dl/service-next.git my-kb
cd my-kb && pnpm install
pnpm create-site                   # guided setup, writes apps/web/.env
pnpm dev                           # → http://localhost:3000
```

Or [download the ZIP](https://github.com/mpalazzo-dl/service-next/archive/refs/heads/main.zip). `npx create-service-next` will work once the `@service-next/*` packages are published to npm.

`create-site` walks you through each part of the setup:
1. Connects to your Contentful space and environment (it can create a sandbox).
2. Installs the model, Views, topics and sample content.
3. Creates the delivery and preview API keys.
4. Sets up Live Preview and publish webhooks for your domains.
5. Optionally connects Salesforce: Cases, signals, Agentforce, Enhanced Chat and customer login.
6. Lets you choose the search provider.
7. Writes `.env`.

## Working in this repo

```bash
pnpm install
pnpm dev                       # site on :3000 (needs apps/web/.env)
pnpm dev:app                   # Contentful app on :1234 (app definition src = http://localhost:1234)
pnpm test && pnpm typecheck
pnpm sn space preflight        # read-only space check
pnpm sn space install --yes    # install into CONTENTFUL_ENVIRONMENT (refuses master without --allow-master)
pnpm sn models diff            # model drift between code and space
pnpm sn doctor
```

## Content model and Salesforce Knowledge

The model is defined in `packages/setup/src/models/content-model.json`. It's the ACES set cut down to 23 types, with `article` shaped like `Knowledge__kav`:

| Salesforce Knowledge | Service Next `article` |
|---|---|
| Title, `UrlName`, Summary | `title`, `slug`, `summary` |
| Record types (FAQ, Procedure, News, …) | `recordType`: FAQ, How To, News, Technical Doc, Troubleshooting |
| `IsVisibleInPkb` / `Csp` / `Prm` / `App` | `channels`: Public / Customer / Partner / Internal. A list, because an article can be visible in more than one channel. Restricted channels are filtered in the query itself, never at render time. |
| Data categories | Taxonomy concepts. The concept notation is `<Group>.<DataCategoryName>`, so mapping runs both ways. |
| `ArticleNumber`, `KnowledgeArticleId` | `articleNumber`, `sfArticleId`. These are filled in by import or sync. |
| Versions, `PublishStatus`, `Language` | Contentful versions, publish status and locales |
| Validation status, approvals | Contentful Workflows and Tasks |
| `NextReviewDate` | `nextReviewDate` |
| Attachments | `attachments`, which link to 📄 PDF Document |
| Article votes | `articleFeedback` tally on the article ({up, down}), shown in the **Service Next entry sidebar**. Also a `Knowledge_Signal__c` in Salesforce when it's connected. |

Service Next goes further than Salesforce Knowledge in two places:
- **Nested articles** (`parentArticle`) give canonical `/articles/{parent}/{child}` URLs.
- **The block library** lets you embed accordions, code samples, callouts, video and collections.

## Service Cloud integration

- **Agentforce grounding.**
  - Endpoints: `GET /api/agent/search`, `GET /api/agent/articles/{id}`, `POST /api/mcp`, and an OpenAPI spec at `/api/agent/openapi.json`.
  - Retrieval uses the site's own search provider and channel rules. There's no Data360 vector store.
  - Agentforce calls these endpoints through the `Service_Next` Named Credential, using the actions and topic in `salesforce/`.
- **Case deflection.** `/support/contact` suggests articles as the customer types. It records a Deflection signal when an article answers the question. Otherwise it creates a Case that includes the articles the customer already read and what they searched for.
- **Signals.** Article votes, comments, deflections and searches with no results go to `Knowledge_Signal__c`. The "Knowledge Content Gaps" report is built on them.
- **My Cases.** Customers sign in through Salesforce Experience Cloud OIDC (`auth.adapter`). Customer login is off by default and pluggable.
- **Enhanced Chat.** When it's configured, Messaging for In-App and Web replaces the built-in assistant. Route it to an Agentforce Service Agent and use Omni-Channel to hand off to a person.
- **Knowledge sync.** `sn import-knowledge` copies Salesforce Knowledge into Contentful, keeping tables, links and images. `sn sync-knowledge` publishes one way from Contentful to Salesforce Knowledge.

See `salesforce/README.md` for how to deploy the Salesforce metadata.
