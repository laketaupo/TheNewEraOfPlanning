# Design: Single-source `.html` content files

**Date:** 2026-07-02 · **Branch:** `review/md-files` · **Status:** Approved

## Goal

One editable file per topic. Today every topic exists twice — a `.md` source and a
generated `.html` sibling. After this change the `.html` file is the only file: it is
both the editable source of truth and the file the browser fetches at runtime. All
`content/**/*.md` files are deleted.

## Non-goals

- No runtime framework/dependency changes (browser stays zero-dependency).
- No change to routing, layouts, ordering (`order.json`), roles, glossary, or FAQ.
- No change to the deploy workflow.

## 1. File format

One file per topic: `content/chapters/<chapter-dir>/<topic-slug>.html` (bare slug —
the name `fetchTopicBodyHtml` already fetches; `NN-` filename prefixes disappear with
the `.md` files; chapter *directory* names are untouched). Structure:

```html
<!--meta
title: "Transport Lead Time"
description: "…"
topicLayout: "node-topic"
estimatedMinutes: 3
bullets:
  - "…"
-->
<p>Body HTML — empty for frontmatter-driven layouts.</p>
```

- The meta block is YAML inside an HTML comment and MUST be the first thing in the
  file. Browsers ignore it, so the file is directly servable.
- All current frontmatter fields keep their exact names and shapes (the full set
  extracted in `gen-content-index.mjs` today: `title`, `description`,
  `estimatedMinutes`, `topicLayout`, `widget`, `widgetStep`, `nodeType`, `summary`,
  `bullets`, `nodeLocation`, `lineInLabel`, `lineOutLabel`, `durationLabel`,
  `transportMode`, `consumptionLabel`, `cards`, `tableColumns`, `tableRows`, `left`,
  `right`, `orgChart`, `roles`, `steps`, `inputs`, `outputs`, `systems`, `tasks`,
  `screenshot`).
- Parsing: `gray-matter` with custom delimiters — `matter(raw, { delimiters:
  ['<!--meta', '-->'] })`.
- `content/configuration/*.md` gets the same treatment: one
  `content/configuration/<slug>.html` per screen (slug keeps its current form,
  filename minus extension), meta fields `title`, `description`, `order`,
  `screenshot`.

## 2. Migration (one-off, then deleted)

`scripts/migrate-md-to-html.mjs` (throwaway):

1. For each `content/chapters/*/*.md` and `content/configuration/*.md`: parse
   frontmatter with `gray-matter`, compile the body with `marked` (gfm), sanitize with
   DOMPurify (`USE_PROFILES: { html: true }`) — byte-identical pipeline to today's
   generator.
2. Write the single `.html`: `<!--meta\n` + frontmatter as YAML + `\n-->\n` + body.
3. Delete the `.md` file.
4. The 58 "Content coming soon" placeholder bodies survive as-is.

The script is deleted in the same PR after the migrated content is committed.
`marked` leaves devDependencies once migration lands.

## 3. Generator changes

- **`scripts/gen-content-index.mjs`** — scans `*.html` instead of `*.md`; parses the
  meta comment; builds `content-index.json` from it exactly as today. It stops
  writing any content files — generate becomes read-only over `content/`.
  Configuration bodies leave the index (metadata only: `title`, `description`,
  `order`, `screenshot`, `slug`). The topic `file` field becomes the `.html`
  filename. Throws with the offending filename if a meta block is missing or
  invalid YAML.
- **`scripts/gen-search-index.mjs`** — reads each topic's `.html`, strips the meta
  comment and tags for the search text (replacing today's markdown stripping);
  configuration entries are indexed from their `.html` files the same way.

## 4. Runtime changes (minimal)

- **Topics:** zero changes — `fetchTopicBodyHtml` already fetches these files; the
  meta comment rides along invisibly in `innerHTML`.
- **Configuration page:** `js/content.js` gains
  `fetchConfigurationBodyHtml(slug)` (mirror of `fetchTopicBodyHtml`, path
  `content/configuration/<slug>.html`). `js/pages/configuration.js` fetches all
  entry bodies with `Promise.all` at render instead of reading `entry.body` from the
  index. `js/lib/configuration.js` keeps returning index metadata.

## 5. Validation & safety

Served HTML is now edited by hand, so the sanitization guarantee moves from
compile-time to validate-time. `npm run validate` additionally checks every content
`.html` file:

- meta comment present and parses as YAML;
- required fields present (`title` non-empty; `topicLayout`, if set, is a registered
  layout key);
- body contains no `<script>`, `<iframe>`, `<object>`, `<embed>`, or inline `on*`
  event-handler attributes, and no `javascript:` URLs (checked via jsdom parse).

Failures throw, so CI and `npm test` enforce it.

## 6. Docs

Update CLAUDE.md and CONTRACTS.md: new content model ("edit the `.html`; the meta
comment holds the metadata"), removal of all `.md`-related instructions
(never-hand-edit-the-html note inverted, `NN-` prefix note, Adding/Removing Content
recipes), the config-manual fetch contract, and the generate pipeline description.

## 7. Testing

- Existing Playwright smoke suite must pass unchanged.
- Spot-check that a migrated topic body is byte-identical to the pre-migration
  generated `.html` body.
- Config page renders after the per-file fetch change; search still finds body text.
- `npm run generate` and `npm run validate` are clean on the migrated tree, and
  re-running generate produces no diff (idempotent, read-only over content/).

## Error handling

- Generator/validator throw with filename + reason on malformed meta.
- Missing body file at runtime: unchanged behavior (`fetchTopicBodyHtml` logs and
  returns `''`; the config fetch helper does the same).
