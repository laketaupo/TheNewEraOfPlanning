# Generation prompt

Paste everything below into a fresh coding-agent session (e.g. Claude Code) started
in an empty directory, with `SPEC.md` from this repo copied alongside it (or piped
in / attached). The agent needs only that file plus this prompt — no other context
from the original repo.

---

You are building a new project from scratch. Read `SPEC.md` in this directory
fully before writing any code — it is the complete architecture spec and is
authoritative over anything that conflicts with it below.

**Scaffold:**
1. Run the official latest-version Next.js generator (TypeScript, App Router,
   Tailwind, ESLint all enabled). Use whatever the tool's current "latest stable"
   invocation is at the time you run it — do not hardcode a version number you
   remember; check what the generator itself installs.
2. Add MDX support via the official `@next/mdx` integration (again: latest stable),
   configured per its current setup docs.
3. Do not pin dependency versions to anything you recall from training — install
   latest stable and let the lockfile record what that resolved to.

**Build, in this order, committing after each step so progress is checkpointed:**
1. Directory structure from SPEC.md §3.
2. `lib/types.ts` — all the typed interfaces implied by SPEC.md §5 (Chapter, Topic,
   GlossaryTerm, FaqEntry, Role, Phase, per-layout prop shapes).
3. `lib/content.ts` — filesystem-backed content loaders (§5.5). No client-side
   fetch of a giant JSON index; server components read the filesystem directly.
4. `lib/storage.ts` + `ProgressProvider`/`ThemeProvider` contexts (§6.4).
5. Routing (§4) — every route in the table, with `generateStaticParams` +
   `notFound()` on every dynamic segment.
6. Root layout (`app/layout.tsx`) with shell chrome mounted once (§6.3): nav
   palette, theme toggle (pre-paint inline script to avoid flash), search modal,
   progress dashboard slot, role matrix, intro overlay, glossary tooltip host.
7. All 9 layout components (§6.1) and all 8 widget components + registry (§6.2).
   Widgets can be minimal/functional placeholders for their internal simulation
   logic (e.g. `what-if` doesn't need production-grade math) — the priority is
   that the registry-dispatch mechanism and prop wiring work correctly, since a
   later pass will port real widget logic from the original site.
8. Glossary tooltip rehype plugin (§6.5).
9. `scripts/gen-search-index.ts`, `scripts/validate-content.ts`,
   `scripts/validate-refs.ts` (§5.6, §7), wired to `npm run generate` / `npm run
   validate` (§8).
10. Seed content (§11) — write it yourself, exercising every layout and widget at
    least once, plus the fixed `learning-phases.json` table from §11.
11. Playwright test suite (§10) covering the listed smoke + interaction cases.
12. A minimal GitHub Actions workflow that runs `npm run validate && npm test` on
    PRs (§9) — do not add a deploy step; deployment is Vercel's git integration,
    configured outside this repo.

**Verification before declaring done:**
- `npm run validate` passes with zero reference errors on the seed content.
- `npm run build` succeeds.
- `npm test` passes.
- Manually confirm (describe what you observed, don't just assert): home page
  loads, one topic of each `topicLayout` renders correctly, theme toggle
  persists across reload, marking a topic complete updates the progress
  dashboard, search finds a seeded term, the nav palette opens on `O`.

**Explicitly do not do:**
- Do not migrate real content from any other project — seed content only.
- Do not add auth, a database, or any account system.
- Do not implement server-side search.
- Do not deploy anywhere yourself — leave that to the user's own Vercel project.

If anything in `SPEC.md` is ambiguous or you have to make a judgment call not
covered by it, state the assumption explicitly in your final summary rather than
silently picking one.
