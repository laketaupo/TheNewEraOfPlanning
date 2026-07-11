# Design: Next.js rewrite of the planning hub

**Date:** 2026-07-11 · **Branch:** `fix/glossary-icon-404-on-chapter` · **Status:** Approved

## Goal

Produce two deliverables — `SPEC.md` and a companion generation prompt — that fully
describe a from-scratch rebuild of this site on Next.js instead of the current
build-free vanilla-JS stack. This design doc records the decisions behind those
deliverables; it does not itself implement the rewrite.

## Non-goals

- No actual scaffolding/coding of the new project in this session.
- No migration of the ~100+ real content files (chapters, topics, glossary, FAQ,
  roles, configuration) — the spec describes the target content format only; real
  content migration is explicitly deferred to a follow-up effort.
- No new git repo is created as part of this work — the user will create it
  separately when ready to build.

## Decisions

1. **Persistence:** client-only, same three `localStorage` keys as today
   (theme/progress/notes) via a typed storage module + React context. No accounts,
   no database, no auth.
2. **Deploy target:** Vercel, using full Next.js SSR/ISR capability (not a static
   export) — chosen over GitHub Pages static export to keep the option open for
   dynamic features later, even though most pages remain statically generated at
   build time via `generateStaticParams`.
3. **Content authoring format:** MDX with YAML frontmatter, replacing the current
   `<!--meta` HTML-comment convention. Widgets and layouts stay selected via
   frontmatter fields (`topicLayout`, `widget`) dispatched through a typed
   component registry — preserving today's "content author sets a field, doesn't
   touch JSX" authoring model — rather than switching to inline JSX widgets.
4. **Content migration:** out of scope for this deliverable. The spec describes the
   target schema and ships sample/seed content only.
5. **Project location:** a new standalone repo, but the user will create it
   themselves later — this session's output stays inside the current repo as
   `SPEC.md` + a generation prompt, not a scaffolded project.
6. **Language:** TypeScript.
7. **Search:** client-side index built at compile time, fetched once and filtered
   in the browser — same UX as today, not a server-side search API.
8. **Routing:** Next.js App Router. Literal routes (`/about`, `/pillars`, etc.) map
   to their own `page.tsx`; the four generic `[theme]/[module]/[chapter]/[topic]`
   segments replace the current custom route-matcher, validated against content via
   `generateStaticParams` + `notFound()`.
9. **Styling:** Tailwind CSS, configured natively (no separate CSS-generation
   script — Next.js's build scans `app/`/`components/` itself).
10. **Versions:** the spec and prompt specify "latest stable" for every tool
    (Next.js, React, TypeScript, Tailwind, MDX tooling) and instruct scaffolding via
    each tool's official latest-version installer, rather than pinning versions
    that would already be stale by build time.

## Feature parity

Full parity with the current site's feature set, ported to React idioms — see the
mapping table in `SPEC.md` §6 (shell chrome, all 8 widgets, all 9 layouts, glossary
tooltips via a compile-time rehype plugin instead of runtime DOM scanning, progress
dashboard, role matrix, search modal, site-wide nav palette, intro overlay,
configuration manual).

## Deliverables

1. **`SPEC.md`** (repo root) — self-contained architecture spec: stack, directory
   layout, routing table, content/frontmatter schema, feature-parity table, tooling
   and CI, written so an AI coding agent needs no other context to start building.
2. **`SPEC-PROMPT.md`** (repo root) — a ready-to-paste prompt that references
   `SPEC.md` and instructs an agent to scaffold the project end-to-end (create-next-app,
   MDX/Tailwind/TypeScript setup, directory structure, routing, content model, shell
   components, widgets) with seed content, not full real-content migration.

## Testing / validation of this deliverable

Not applicable in the traditional sense (no code is executed) — verification is the
self-review pass (placeholders, internal consistency, scope, ambiguity) plus user
sign-off on the written `SPEC.md` and `SPEC-PROMPT.md`.
