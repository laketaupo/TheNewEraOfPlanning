// Derives the site base path from where this script is loaded, so the same
// files work whether served at "/" (local dev) or "/TheNewEraOfPlanning/" (GitHub Pages).
function detectBase() {
  // import.meta.url is this module's own resolved URL — valid whether it was
  // reached via a static or dynamic import. document.currentScript can't be used
  // here: it's always null inside a module script, and this file is never
  // referenced by a literal <script src> tag (only imported from js/app.js).
  const u = new URL(import.meta.url);
  // .../BASE/js/base-url.js -> BASE (with trailing slash)
  return u.pathname.replace(/js\/base-url\.js$/, '');
}

export const BASE = detectBase();

/** Joins BASE with a relative path (no leading slash expected on `path`). */
export function url(path = '') {
  return BASE + path.replace(/^\/+/, '');
}

/** Strips BASE from an absolute pathname, returning the route-relative path (no leading/trailing slash). */
export function stripBase(pathname) {
  let rel = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname.replace(/^\/+/, '');
  return rel.replace(/^\/+|\/+$/g, '');
}
