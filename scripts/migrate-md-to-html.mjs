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
