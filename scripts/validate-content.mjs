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

function* walkElements(root) {
  for (const el of root.querySelectorAll('*')) {
    yield el;
    if (el.tagName.toUpperCase() === 'TEMPLATE' && el.content) {
      yield* walkElements(el.content);
    }
  }
}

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
  // A browser's HTML parser closes `<!--meta ... -->` at the FIRST literal "-->"
  // it finds anywhere, including mid-line inside a YAML string value. gray-matter's
  // delimiter matching, by contrast, only recognizes a line that is exactly "-->".
  // If a meta field's value contains an inline "-->", gray-matter keeps it as
  // ordinary YAML (invisible to the checks above) while the browser truncates the
  // comment early and parses everything after it as live DOM — an XSS vector that
  // bypasses this validator entirely. Detect that divergence here.
  const firstCloseIdx = raw.indexOf('-->');
  if (firstCloseIdx === -1) {
    errors.push(`${relPath}: meta comment has no closing "-->"`);
  } else {
    const browserComment = raw.slice(0, firstCloseIdx + 3);
    let browserFm;
    try {
      ({ data: browserFm } = matter(`${browserComment}\n`, META_DELIMITERS));
    } catch (err) {
      errors.push(`${relPath}: meta comment contains an embedded "-->" that terminates the HTML comment early — this breaks out of the comment and could inject live content (re-parse failed: ${err.message})`);
      browserFm = undefined;
    }
    if (browserFm !== undefined && JSON.stringify(browserFm) !== JSON.stringify(fm)) {
      errors.push(`${relPath}: meta comment contains an embedded "-->" that terminates the HTML comment early — this breaks out of the comment and could inject live content`);
    }
  }
  const dom = new JSDOM(`<body>${content}</body>`);
  for (const el of walkElements(dom.window.document.body)) {
    const tag = el.tagName.toLowerCase();
    if (FORBIDDEN_TAGS.has(el.tagName.toUpperCase())) errors.push(`${relPath}: forbidden <${tag}> element`);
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
