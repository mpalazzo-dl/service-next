/**
 * Copyright 2026 The Service Next authors
 * SPDX-License-Identifier: Apache-2.0
 *
 * GraphQL fragments.
 *
 * Loading model (replaces the hack's one-request-per-block N+1):
 *   1. the route query (page / article) returns rich text as `json` only and page body blocks as references;
 *   2. `resolveEmbeds()` collects every embedded-entry and entry-hyperlink target id from the rich text JSON and
 *      fetches them in batched `entryCollection(where: { sys: { id_in } })` queries, level by level.
 * Rich text `links` are never selected: each one costs ~1000 complexity, so a collection of 15 accordions blew the
 * 11k limit on its own. A page costs 2–4 requests whatever its size.
 *
 * Every entry selects `__typename` and `sys { id }`: Live Preview's useContentfulLiveUpdates and the inspector need
 * both to match edits to the data.
 */

export const ASSET = /* GraphQL */ `
  fragment Asset on Asset { sys { id } url title description width height contentType fileName size }
`;

/** Parent chain is a fixed-depth selection (GraphQL has no recursion). Depth = knowledge.articleTreeMaxDepth. */
export const ARTICLE_PATH = /* GraphQL */ `
  fragment ArticlePath on Article { slug parentArticle { slug parentArticle { slug parentArticle { slug } } } }
`;

export const LINK_TARGETS = /* GraphQL */ `
  fragment LinkTarget on Link {
    __typename sys { id } internalTitle target
    link {
      __typename
      ... on Page { sys { id } slug }
      ... on Article { sys { id } ...ArticlePath }
      ... on PdfDocument { sys { id } slug }
    }
  }
  fragment ExternalLinkTarget on ExternalLink { __typename sys { id } internalTitle url: link target }
`;

export const BUTTON = /* GraphQL */ `
  fragment Button on Button {
    __typename sys { id } title buttonStyle rightIcon
    link {
      __typename
      ... on Link { ...LinkTarget }
      ... on ExternalLink { ...ExternalLinkTarget }
      ... on Modal { sys { id } }
    }
  }
  fragment LinkText on LinkText {
    __typename sys { id } title
    link { __typename ... on Link { ...LinkTarget } ... on ExternalLink { ...ExternalLinkTarget } }
  }
`;

export const IMAGE = /* GraphQL */ `
  fragment Image on Image { __typename sys { id } internalTitle altText footnote image { ...Asset } }
`;


export const BLOCKS = /* GraphQL */ `
  fragment CodeEmbed on CodeEmbed { __typename sys { id } code }
  fragment VideoEmbed on VideoEmbed { __typename sys { id } internalTitle embedCode }
  fragment InfoPanel on InfoPanel { __typename sys { id } type text { json } }
  fragment RichTextSection on RichTextSection {
    __typename sys { id } internalTitle alignment
    bodyCopy {
      json }
  }
  fragment Accordions on Accordions {
    __typename sys { id } internalTitle hideOnDesktop defaultOpen
    accordionsCollection(limit: 15) {
      items { __typename sys { id } headline icon { ...Image } bodyCopy { json } }
    }
  }
  fragment Card on Card {
    __typename sys { id } internalTitle
    image { ...Image }
    cardBody { json }
    buttonsCollection(limit: 3) { items { ...Button } }
  }
  fragment Collection on Collection {
    __typename sys { id } internalTitle display
    itemsCollection(limit: 8) { items { ...Card } }
  }
  fragment Banner on Banner {
    __typename sys { id } internalTitle headline mediaAlignment theme
    bodyCopy { json }
    buttonsCollection(limit: 3) { items { ...Button } }
    media { ...Image }
  }
  fragment Lockup on Lockup {
    __typename sys { id } internalTitle headline subhead mediaSize mediaAlignment
    bodyCopy { json }
    buttonsCollection(limit: 2) { items { ...Button } }
    media { __typename ... on Image { ...Image } ... on VideoEmbed { ...VideoEmbed } }
  }
`;

/** Every embeddable type (blocks, inline Button/LinkText, hyperlink targets) for entryCollection(id_in) batches. */
export const BLOCK_SPREADS = /* GraphQL */ `
  ... on RichTextSection { ...RichTextSection }
  ... on Accordions { ...Accordions }
  ... on Banner { ...Banner }
  ... on Lockup { ...Lockup }
  ... on Collection { ...Collection }
  ... on Image { ...Image }
  ... on VideoEmbed { ...VideoEmbed }
  ... on CodeEmbed { ...CodeEmbed }
  ... on InfoPanel { ...InfoPanel }
  ... on Button { ...Button }
  ... on LinkText { ...LinkText }
  ... on Article { ...ArticlePath }
  ... on Page { slug }
  ... on PdfDocument { slug }
  ... on Modal { modalHeader modalBodyCollection(limit: 5) { items { __typename sys { id } } } }
`;

export const METADATA = /* GraphQL */ `
  fragment Metadata on Metadata {
    title description socialTitle socialDescription searchEngineVisibility searchIndex keywords
    socialImage { url width height }
  }
`;

export const ARTICLE_CARD = /* GraphQL */ `
  fragment ArticleCard on Article {
    __typename sys { id publishedAt }
    title slug summary publishDate recordType channels articleNumber
    parentArticle { slug title parentArticle { slug title parentArticle { slug title } } }
    contentfulMetadata { concepts { id } }
  }
`;

export const ALL_FRAGMENTS = [ASSET, ARTICLE_PATH, LINK_TARGETS, BUTTON, IMAGE, BLOCKS].join('\n');
