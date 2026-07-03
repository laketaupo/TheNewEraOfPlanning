# Single-Source `.html` Content Files — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make each topic's `.html` file the single editable source of truth (metadata in a leading `<!--meta` YAML comment) and delete all `content/**/*.md` files.

**Architecture:** The runtime already fetches per-topic `.html` files (`fetchTopicBodyHtml` in `js/content.js`), so topics need zero runtime changes. A one-off script migrates every `.md` (frontmatter + compiled body) into its sibling `.html`; the generator scripts flip from parsing markdown to parsing the meta comment; the Configuration Manual moves from index-embedded bodies to the same per-file pattern; a new validate script replaces the compile-time DOMPurify guarantee.

**Tech Stack:** Node ES modules, `gray-matter` (custom delimiters `['<!--meta', '-->']`), `jsdom` (validation), `marked`+`dompurify` (migration only, then `marked` is removed).

**Spec:** `docs/superpowers/specs/2026-07-02-html-single-source-design.md`

## Global Constraints

- Meta block format: file MUST start with the line `<!--meta`, then YAML, then a line `-->`; parsed with `matter(raw, { delimiters: ['<!--meta', '-->'] })`.
- All existing frontmatter field names/shapes are preserved verbatim (full list in spec §1).
- Topic files are bare-slug: `content/chapters/<chapter-dir>/<topic-slug>.html` (no `NN-` prefix on files; chapter directory names unchanged). Configuration slugs keep their current filename-minus-extension form (e.g. `01-example-screen`).
- Browser runtime stays zero-dependency; all internal URLs built with `url()` from `js/base-url.js`.
- `npm run generate` becomes read-only over `content/` (writes only `data/*.json` and `css/site.css`).
- Generator/validator throw with offending filename + reason on malformed meta.
- **Parallel execution note:** Wave 1 tasks (1–6) touch disjoint files and run as parallel subagents. Subagents MUST NOT run `git commit` (shared working tree) — the coordinator commits after reviewing each wave.

---

## Wave 1 — parallel tasks (disjoint files)

### Task 1: Migration script

**Files:**
- Create: `scripts/migrate-md-to-html.mjs`

**Interfaces:**
- Consumes: existing `content/chapters/*/*.md`, `content/configuration/*.md`, existing generated sibling `.html` artifacts.
- Produces: single-source `.html` files (meta comment + body) in place; deletes the `.md` sources. Run by the coordinator in Wave 2 (NOT by this task).

- [ ] **Step 1: Write the script**

```js
#!/usr/bin/env node
// One-off migration to single-source content .html files (see
// docs/superpowers/specs/2026-07-02-html-single-source-design.md).
// For every content .md: parse frontmatter, compile+sanitize the body with the exact
// pipeline gen-content-index.mjs used, verify it matches the previously generated
// sibling .html artifact, write "<!--meta\n<yaml>\n-->\n<body>" to the .html, delete
// the .md. Delete this script after the migrated tree is committed.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { marked } from 'marked';
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_DIR = join(ROOT, 'content');
const META_DELIMITERS = { delimiters: ['<!--meta', '-->'] };

const DOMPurify = createDOMPurify(new JSDOM('').window);
marked.setOptions({ gfm: true, breaks: false });

function migrateFile(mdPath, htmlPath) {
  const raw = readFileSync(mdPath, 'utf8');
  const { data: fm, content } = matter(raw);
  const body = DOMPurify.sanitize(marked.parse(content), { USE_PROFILES: { html: true } });
  // Safety net: the recompiled body must equal the committed generated artifact (topics only;
  // configuration never had sibling .html files).
  if (existsSync(htmlPath)) {
    const prev = readFileSync(htmlPath, 'utf8');
    if (prev !== body) throw new Error(`Compiled body differs from existing artifact: ${htmlPath}`);
  }
  const out = matter.stringify(body ? `\n${body}` : '', fm, META_DELIMITERS);
  // Round-trip check: the file we write must parse back to identical meta + body.
  const back = matter(out, META_DELIMITERS);
  if (JSON.stringify(back.data) !== JSON.stringify(fm)) throw new Error(`Meta round-trip failed: ${mdPath}`);
  if (back.content.trim() !== body.trim()) throw new Error(`Body round-trip failed: ${mdPath}`);
  writeFileSync(htmlPath, out);
  unlinkSync(mdPath);
}

let count = 0;
const chapterDirs = readdirSync(join(CONTENT_DIR, 'chapters')).filter((d) =>
  statSync(join(CONTENT_DIR, 'chapters', d)).isDirectory(),
);
for (const chapterSlug of chapterDirs) {
  const dir = join(CONTENT_DIR, 'chapters', chapterSlug);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const topicSlug = file.replace(/\.md$/, '').replace(/^\d+-/, '');
    migrateFile(join(dir, file), join(dir, `${topicSlug}.html`));
    count++;
  }
}
const configDir = join(CONTENT_DIR, 'configuration');
for (const file of readdirSync(configDir).filter((f) => f.endsWith('.md'))) {
  const slug = file.replace(/\.md$/, '');
  migrateFile(join(configDir, file), join(configDir, `${slug}.html`));
  count++;
}
console.log(`Migrated ${count} markdown files to single-source .html.`);
```

- [ ] **Step 2: Verify on a scratch fixture (do NOT run against `content/`)**

Copy one real chapter into the scratchpad, run the same logic against it, and confirm output. Exact check:

```bash
SCRATCH="$(mktemp -d)" && mkdir -p "$SCRATCH/content/chapters" "$SCRATCH/content/configuration" "$SCRATCH/scripts" \
  && cp -r content/chapters/01-understanding-basics "$SCRATCH/content/chapters/" \
  && cp content/configuration/*.md "$SCRATCH/content/configuration/" \
  && cp scripts/migrate-md-to-html.mjs "$SCRATCH/scripts/" \
  && ln -s "$(pwd)/node_modules" "$SCRATCH/node_modules" \
  && node "$SCRATCH/scripts/migrate-md-to-html.mjs" \
  && head -12 "$SCRATCH"/content/chapters/01-understanding-basics/*.html | head -30 \
  && ls "$SCRATCH"/content/chapters/01-understanding-basics/*.md 2>/dev/null; echo "md remaining (want no output above)"
```

Expected: `Migrated N markdown files...`, each `.html` starts with `<!--meta`, no `.md` files remain in the fixture, and no mismatch errors were thrown (the artifact-equality check ran against the copied real `.html` siblings).

- [ ] **Step 3: Syntax check the committed script**

Run: `node --check scripts/migrate-md-to-html.mjs`
Expected: no output, exit 0.

### Task 2: Rework `scripts/gen-content-index.mjs`

**Files:**
- Modify: `scripts/gen-content-index.mjs`

**Interfaces:**
- Consumes: single-source `.html` files (Task 1's format).
- Produces: `data/content-index.json` with the same schema as today except: `topics[].file` is the `.html` filename (e.g. `"the-four-systems.html"`), and `configuration[]` entries have NO `body` field (fields: `title`, `description`, `order`, `screenshot`, `slug`). Exports nothing; run via `npm run generate`.

- [ ] **Step 1: Replace the markdown pipeline with meta-comment parsing**

Apply these changes (rest of the file — ordering, adjacency, roles, glossary, faq, assembly — stays byte-identical):

Header comment (lines 1–9) becomes:

```js
#!/usr/bin/env node
// Generates /data/content-index.json from content/**.
// Content files are single-source .html (leading <!--meta YAML--> comment + served body —
// see docs/superpowers/specs/2026-07-02-html-single-source-design.md). This script only
// READS content/: it parses each file's meta comment into the index (metadata only, no
// body content — the app fetches the .html files directly at runtime, see js/content.js).
// Run manually (or in CI) whenever content/roles/glossary/faq/order.json change; commit the output.
```

Imports: drop `marked`, `JSDOM`, `createDOMPurify`, and the two setup lines (`const DOMPurify = ...`, `marked.setOptions(...)`); drop `writeFileSync`'s use for content files (keep the import — it still writes `data/content-index.json`). Add after `CONTENT_DIR`:

```js
const META_DELIMITERS = { delimiters: ['<!--meta', '-->'] };

function parseMeta(absPath) {
  const raw = readFileSync(absPath, 'utf8');
  if (!raw.startsWith('<!--meta')) throw new Error(`Missing <!--meta --> header: ${absPath}`);
  try {
    return matter(raw, META_DELIMITERS).data;
  } catch (err) {
    throw new Error(`Invalid meta YAML in ${absPath}: ${err.message}`);
  }
}
```

Topic loop: delete `slugFromFilename`, and replace the per-file body (currently `const raw = ...` through `writeFileSync(...bodyHtml)`) with:

```js
  const files = readdirSync(dir).filter((f) => f.endsWith('.html'));
  for (const file of files) {
    const fm = parseMeta(join(dir, file));
    const topicSlug = file.replace(/\.html$/, '');
```

(the `topics.push({...})` block keeps every field verbatim, including `file` — which now naturally holds the `.html` filename.)

Configuration section becomes:

```js
// ---- Configuration manual (single-source .html; bodies fetched at runtime, not embedded) ----
const configDir = join(CONTENT_DIR, 'configuration');
const configuration = readdirSync(configDir)
  .filter((f) => f.endsWith('.html'))
  .map((f) => {
    const fm = parseMeta(join(configDir, f));
    const slug = f.replace(/\.html$/, '');
    return { title: fm.title ?? '', description: fm.description ?? '', order: fm.order ?? 0, screenshot: fm.screenshot ?? '', slug };
  })
  .sort((a, b) => a.order - b.order);
```

- [ ] **Step 2: Verify**

Run: `node --check scripts/gen-content-index.mjs`
Expected: exit 0. (Full run happens in Wave 2 after migration — running it now would fail because the `.html` files don't have meta headers yet. Do not run it against `content/`.)

### Task 3: Rework `scripts/gen-search-index.mjs`

**Files:**
- Modify: `scripts/gen-search-index.mjs`

**Interfaces:**
- Consumes: `data/content-index.json` (Task 2's shape: `topics[].file` = `.html` filename; `configuration[]` has no `body`), single-source `.html` files.
- Produces: `data/search-index.json`, same entry shape as today (`{url,title,description,text}`).

- [ ] **Step 1: Replace markdown stripping with meta-comment + tag stripping**

Replace the whole file with:

```js
#!/usr/bin/env node
// Generates /data/search-index.json: {url,title,description,text}[] per topic.
// Replaces Pagefind — matched client-side by js/shell/search.js via simple substring scoring.
// Content files are single-source .html (<!--meta--> comment + body); search text is the
// body with the meta comment and all tags stripped.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_DIR = join(ROOT, 'content');
const META_DELIMITERS = { delimiters: ['<!--meta', '-->'] };
const index = JSON.parse(readFileSync(join(ROOT, 'data/content-index.json'), 'utf8'));

function bodyText(absPath) {
  try {
    const raw = readFileSync(absPath, 'utf8');
    const { content } = matter(raw, META_DELIMITERS);
    return content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

const entries = index.topics.map((t) => {
  const text = bodyText(join(CONTENT_DIR, 'chapters', t.chapterSlug, t.file));
  // Fold in meta-derived prose fields so node-topic/card-grid/etc. topics (which have no body) are searchable too.
  const extra = [t.summary, ...(t.bullets ?? []), ...(t.cards ?? []).map((c) => `${c.title} ${c.description}`)]
    .filter(Boolean)
    .join(' ');
  return { url: t.url, title: t.title, description: t.description, text: `${extra} ${text}`.trim().slice(0, 2000) };
});

// FAQ + configuration entries are also searchable.
for (const f of index.faq) {
  entries.push({ url: `faq#${f.slug}`, title: f.question, description: f.answer.slice(0, 160), text: f.answer });
}
for (const c of index.configuration) {
  entries.push({
    url: `technology/configuration#${c.slug}`,
    title: c.title,
    description: c.description,
    text: bodyText(join(CONTENT_DIR, 'configuration', `${c.slug}.html`)),
  });
}

writeFileSync(join(ROOT, 'data/search-index.json'), JSON.stringify(entries));
console.log(`Wrote data/search-index.json: ${entries.length} entries.`);
```

- [ ] **Step 2: Verify**

Run: `node --check scripts/gen-search-index.mjs`
Expected: exit 0. (Full run in Wave 2.)

### Task 4: Content validation script

**Files:**
- Create: `scripts/validate-content.mjs`
- Modify: `package.json` (the `"validate"` script line ONLY — Wave 2 touches devDependencies)

**Interfaces:**
- Consumes: single-source `.html` files under `content/chapters/` and `content/configuration/`.
- Produces: exit 0 / exit 1 with per-file errors; wired into `npm run validate` after `validate-refs.mjs`.

- [ ] **Step 1: Write the script**

```js
#!/usr/bin/env node
// Validates every single-source content .html file. The old markdown pipeline sanitized
// bodies at compile time; content .html is now served to the browser verbatim, so the
// no-active-content guarantee is enforced here instead. Checks per file:
//   1. leading <!--meta --> header present and parses as YAML
//   2. required meta fields (title; topicLayout, when set, is a registered layout key)
//   3. body has no <script>/<iframe>/<object>/<embed>, inline on* handlers, or javascript: URLs
// Exits non-zero listing every violation. Run via `npm run validate`.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { JSDOM } from 'jsdom';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_DIR = join(ROOT, 'content');
const META_DELIMITERS = { delimiters: ['<!--meta', '-->'] };
// Keep in sync with js/layouts/layout-registry.js.
const LAYOUT_KEYS = new Set([
  'prose-topic', 'node-topic', 'card-grid', 'comparison', 'data-table',
  'full-widget', 'rasci-table', 'ui-training', 'process-step-detail',
]);
const FORBIDDEN_TAGS = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED']);

const errors = [];

function checkFile(absPath, relPath, { topic }) {
  const raw = readFileSync(absPath, 'utf8');
  if (!raw.startsWith('<!--meta')) { errors.push(`${relPath}: missing <!--meta --> header`); return; }
  let fm, content;
  try {
    ({ data: fm, content } = matter(raw, META_DELIMITERS));
  } catch (err) {
    errors.push(`${relPath}: invalid meta YAML (${err.message})`);
    return;
  }
  if (!fm.title) errors.push(`${relPath}: meta is missing "title"`);
  if (topic && fm.topicLayout !== undefined && !LAYOUT_KEYS.has(fm.topicLayout)) {
    errors.push(`${relPath}: unknown topicLayout "${fm.topicLayout}"`);
  }
  const dom = new JSDOM(`<body>${content}</body>`);
  for (const el of dom.window.document.body.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (FORBIDDEN_TAGS.has(el.tagName)) errors.push(`${relPath}: forbidden <${tag}> element`);
    for (const attr of el.attributes) {
      if (/^on/i.test(attr.name)) errors.push(`${relPath}: inline event handler "${attr.name}" on <${tag}>`);
      if ((attr.name === 'href' || attr.name === 'src' || attr.name === 'xlink:href')
        && attr.value.replace(/\s+/g, '').toLowerCase().startsWith('javascript:')) {
        errors.push(`${relPath}: javascript: URL on <${tag}>`);
      }
    }
  }
}

const chapterDirs = readdirSync(join(CONTENT_DIR, 'chapters')).filter((d) =>
  statSync(join(CONTENT_DIR, 'chapters', d)).isDirectory(),
);
let count = 0;
for (const chapterSlug of chapterDirs) {
  const dir = join(CONTENT_DIR, 'chapters', chapterSlug);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.html'))) {
    checkFile(join(dir, f), `content/chapters/${chapterSlug}/${f}`, { topic: true });
    count++;
  }
}
for (const f of readdirSync(join(CONTENT_DIR, 'configuration')).filter((f) => f.endsWith('.html'))) {
  checkFile(join(CONTENT_DIR, 'configuration', f), `content/configuration/${f}`, { topic: false });
  count++;
}

if (errors.length > 0) {
  console.error(`validate-content: ${errors.length} error(s) across ${count} files:`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`validate-content: ${count} content files valid.`);
```

- [ ] **Step 2: Wire into `npm run validate`**

In `package.json`, change:

```json
"validate": "node scripts/validate-refs.mjs",
```

to:

```json
"validate": "node scripts/validate-refs.mjs && node scripts/validate-content.mjs",
```

- [ ] **Step 3: Verify the checker catches violations**

```bash
node --check scripts/validate-content.mjs && node -e "
import('node:fs').then(({ writeFileSync, readFileSync }) => {
  // Feed the checker logic a bad fixture by running it against a scratch content tree.
});" 
SCRATCH="$(mktemp -d)" && mkdir -p "$SCRATCH/content/chapters/x" "$SCRATCH/content/configuration" \
  && printf '<!--meta\ntitle: \"T\"\ntopicLayout: \"prose-topic\"\n-->\n<p onclick=\"x()\">hi</p><script>alert(1)</script>' > "$SCRATCH/content/chapters/x/bad.html" \
  && cp scripts/validate-content.mjs "$SCRATCH/validate-content.mjs" \
  && mkdir "$SCRATCH/scripts" && mv "$SCRATCH/validate-content.mjs" "$SCRATCH/scripts/" \
  && ln -s "$(pwd)/node_modules" "$SCRATCH/node_modules" \
  && node "$SCRATCH/scripts/validate-content.mjs"; echo "exit=$? (want 1, with forbidden-script + onclick errors)"
```

Expected: exit 1 with two errors (`forbidden <script> element`, `inline event handler "onclick"`).

### Task 5: Runtime — configuration bodies fetched per file

**Files:**
- Modify: `js/content.js` (append one export)
- Modify: `js/pages/configuration.js`
- Modify: `js/lib/configuration.js` (comment only)

**Interfaces:**
- Consumes: `getConfigurationEntries()` (unchanged), `url()` from `js/base-url.js`.
- Produces: `export async function fetchConfigurationBodyHtml(slug) -> Promise<string>` in `js/content.js` (returns `''` on fetch failure, like `fetchTopicBodyHtml`).

- [ ] **Step 1: Add the fetch helper to `js/content.js`** (append after `fetchTopicBodyHtml`):

```js
/**
 * Fetches one configuration screen's body HTML from content/configuration/<slug>.html
 * (single-source file: leading <!--meta --> YAML comment + served body — the comment is
 * inert once in the DOM). Mirrors fetchTopicBodyHtml's no-cache, ''-on-error behavior.
 */
export async function fetchConfigurationBodyHtml(slug) {
  const res = await fetch(url(`content/configuration/${slug}.html`));
  if (!res.ok) {
    console.error(`Failed to load configuration body html for ${slug}: ${res.status}`);
    return '';
  }
  return res.text();
}
```

- [ ] **Step 2: Fetch bodies in `js/pages/configuration.js`**

Header comment (lines 1–4) becomes:

```js
// Port of src/pages/technology/configuration/index.astro for the build-free SPA.
// Static route (no params). Configuration bodies live in single-source
// content/configuration/<slug>.html files (sanitization enforced by scripts/validate-content.mjs),
// fetched per-render via fetchTopicBodyHtml's sibling fetchConfigurationBodyHtml — the fetched
// HTML is validated repo content, interpolated directly, never re-escaped.
```

Add the import: `import { fetchConfigurationBodyHtml } from '../content.js';`

Change `entryHtml(entry, index, total)` to `entryHtml(entry, body, index, total)` and its body line from:

```js
  const body = entry.body ? `<div class="config-prose prose prose-gray dark:prose-invert max-w-none">${entry.body}</div>` : '';
```

to:

```js
  const bodyHtml = body ? `<div class="config-prose prose prose-gray dark:prose-invert max-w-none">${body}</div>` : '';
```

(and `${body}` in the returned template becomes `${bodyHtml}`).

In `render()`, replace:

```js
  const entries = getConfigurationEntries();
```

with:

```js
  const entries = getConfigurationEntries();
  const bodies = await Promise.all(entries.map((e) => fetchConfigurationBodyHtml(e.slug)));
```

and the map call becomes `entries.map((entry, i) => entryHtml(entry, bodies[i], i, entries.length))`. Also update the empty-state copy `Add Markdown files to` → `Add .html files to`.

- [ ] **Step 3: Update `js/lib/configuration.js`'s header comment**

```js
// Port of src/lib/configuration.ts for the build-free SPA.
// Returns configuration-manual metadata (title/description/order/screenshot/slug) from the
// cached index, pre-sorted by `order`. Bodies are NOT in the index — js/pages/configuration.js
// fetches content/configuration/<slug>.html per render (see js/content.js).
```

- [ ] **Step 4: Verify**

Run: `node --check js/content.js && node --check js/pages/configuration.js && node --check js/lib/configuration.js`
Expected: exit 0 for all. (Behavior verified end-to-end in Wave 2 via `npm test` + dev-server check.)

### Task 6: Documentation (CLAUDE.md + CONTRACTS.md)

**Files:**
- Modify: `CLAUDE.md`
- Modify: `CONTRACTS.md`

**Interfaces:** none (prose only). Describe the world AFTER Wave 2 completes.

- [ ] **Step 1: Update CONTRACTS.md**

- §1 schema: `"file": "example.html", // ACTUAL filename on disk (bare topic slug + .html)`; the `configuration` line drops `"body"`: `{ "title": "", "description": "", "order": 0, "screenshot": "", "slug": "" }`.
- §1 "Generated HTML artifact" paragraph → replace with:

```markdown
**Single-source content files:** `content-index.json` carries metadata only — no body content.
Each topic lives in exactly one file, `content/chapters/<chapterSlug>/<topicSlug>.html`, which is
both the editable source of truth AND what the app fetches at runtime. The file starts with a
`<!--meta` YAML comment holding all metadata (parsed by the generator via gray-matter custom
delimiters); everything after the closing `-->` is the served body (empty for meta-driven
layouts). At navigation time `js/pages/topic.js` calls `fetchTopicBodyHtml(chapterSlug, topicSlug)`
(in `js/content.js`), which fetches that file and returns the response text — the meta comment
rides along and is inert in the DOM. This is a per-topic network request on every topic
navigation (not preloaded, not cached across topics). Configuration screens follow the same
pattern: `content/configuration/<slug>.html`, fetched via `fetchConfigurationBodyHtml(slug)`.
```

- §2: replace the `bodyHtml is NOT part of content-index.json…` sentence block with: `bodyHtml` is NOT part of `content-index.json` — it's the body portion of the single-source `content/chapters/<chapterSlug>/<topicSlug>.html` file (see §1), fetched per-navigation by `buildSharedProps` via `fetchTopicBodyHtml`. There is still no client-side markdown parsing — content is authored directly as HTML.
- §6 Security → replace both paragraphs' markdown-pipeline description with:

```markdown
Content bodies are authored directly as HTML in the single-source `content/**/*.html` files and
served to the browser verbatim — there is no compile-time sanitizer pass anymore. The
no-active-content guarantee is enforced by `scripts/validate-content.mjs` (run in `npm run
validate`): no `<script>`/`<iframe>`/`<object>`/`<embed>`, no inline `on*` handlers, no
`javascript:` URLs. Content is first-party, git-reviewed material; the validator is the gate.
There is no client-side markdown-rendering trust boundary (`marked`/`DOMPurify` are not shipped
to the browser). `js/pages/topic.js` interpolates the fetched `bodyHtml` directly as trusted,
validated repo content (see §2).

Meta-derived strings (from the `<!--meta` YAML comment) are NOT pre-rendered HTML — layouts
interpolate them into template literals themselves, so they remain untrusted at render time:
- Every meta string: `textContent` / `escapeHtml()` (from `js/markdown.js`), never raw `innerHTML`.
```

- [ ] **Step 2: Update CLAUDE.md**

Rewrite the affected passages to describe the new model (keep surrounding structure):
- **Commands section:** `npm run generate` no longer writes content files — it reads the single-source `.html` files' meta comments and writes only `data/*.json` + `css/site.css`; `npm run validate` now also runs `scripts/validate-content.mjs` (meta well-formedness + no-active-content check). Dependencies note: `marked` removed; `gray-matter` parses the meta comments; `dompurify`+`jsdom` used by validate-content.
- **Content Model section:** replace the `.md`/`.html` sibling description with: each topic is a single `content/chapters/<chapter>/<topic-slug>.html` file — a leading `<!--meta` YAML comment (all former frontmatter fields, unchanged names) followed by the served body HTML. Edit this file directly; there is no markdown step. Filenames are bare slugs (no `NN-` prefix); ordering comes from `order.json`. Remove the "Numeric filename prefixes" paragraph and the "never hand-edit the .html" instruction (inverted now).
- **"Topic frontmatter"** → rename references to "topic meta"; the `topicLayout` table stays.
- **Configuration manual:** one `.html` per screen with meta fields `title`, `description`, `order`, `screenshot`; bodies fetched at runtime via `fetchConfigurationBodyHtml`, no longer embedded in the index.
- **Adding/Removing Content:** "add `topic-slug.html` (meta comment + body)" instead of `.md`; removal deletes the one `.html` file.
- Add one line to the top architecture note: content files are single-source `.html` (meta comment + body) as of 2026-07-02; the former `.md` sources are gone.

- [ ] **Step 3: Verify**

Run: `grep -n "\.md" CLAUDE.md | grep -v "CONTRACTS.md\|CLAUDE.md\|_meta.json\|chapter-phases\|order.json" | head`
Expected: no remaining claims that topics/configuration are authored in `.md` (references to JSON files and doc filenames are fine).

---

## Wave 2 — sequential integration (coordinator runs after Wave 1 review)

### Task 7: Migrate, regenerate, verify, clean up

**Files:**
- Delete: all `content/chapters/*/*.md`, `content/configuration/*.md` (via the migration run), then `scripts/migrate-md-to-html.mjs`
- Modify: `package.json` + `package-lock.json` (remove `marked`), `data/content-index.json`, `data/search-index.json`, every content `.html`

- [ ] **Step 1: Run the migration**

Run: `node scripts/migrate-md-to-html.mjs`
Expected: `Migrated 262 markdown files to single-source .html.` (261 topics + 1 configuration screen), zero mismatch/round-trip errors.

- [ ] **Step 2: Confirm no `.md` remains under content/**

Run: `find content -name '*.md' | wc -l`
Expected: `0`

- [ ] **Step 3: Regenerate and check idempotency**

Run: `npm run generate && git status --short -- content/ | wc -l`
Expected: generate succeeds (`Wrote data/content-index.json: 261 topics...`), and the second command prints the count of migrated files — then run `npm run generate` AGAIN and confirm `git diff --name-only -- content/` output is unchanged between runs (generate is read-only over content/).

- [ ] **Step 4: Validate + test**

Run: `npm run validate && npm test`
Expected: `validate-refs: all references valid.`, `validate-content: 262 content files valid.`, Playwright suite passes.

- [ ] **Step 5: Live smoke check**

Start `npm run dev` (background), then:

```bash
curl -s http://localhost:8080/content/chapters/01-understanding-basics/bod-transport-lead-time.html | head -5
curl -s http://localhost:8080/data/content-index.json | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const i=JSON.parse(d);console.log('topics:',i.topics.length,'config body gone:',i.configuration.every(c=>c.body===undefined));})"
```

Expected: first shows `<!--meta` header then YAML; second prints `topics: 261 config body gone: true`.

- [ ] **Step 6: Remove migration script + `marked`**

Run: `git rm scripts/migrate-md-to-html.mjs` (after it's been committed with Wave 1, or plain `rm` if reviewing pre-commit), remove `"marked": "^18.0.5",` from `package.json` devDependencies, run `npm install`, then re-run `npm run generate && npm run validate && npm test` to prove nothing needed it.
Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: single-source .html content files — migrate content, rework generators, per-file config fetch

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Self-review notes

- Spec coverage: §1 format → Tasks 1/2; §2 migration → Tasks 1/7; §3 generators → Tasks 2/3; §4 runtime → Task 5; §5 validation → Task 4; §6 docs → Task 6; §7 testing → Task 7. No gaps.
- Type consistency: `META_DELIMITERS = { delimiters: ['<!--meta', '-->'] }` identical in Tasks 1–4; `fetchConfigurationBodyHtml(slug)` name matches between Tasks 5 and 6; `topics[].file` = `.html` filename agreed between Tasks 2 and 3; configuration entry shape (no `body`) agreed between Tasks 2, 3, 5, 6.
