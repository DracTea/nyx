import fs from "node:fs";
import path from "node:path";
import { allPages, groups } from "../docs-src/pages.mjs";

const root = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(root, "docs-src");
const outDir = path.join(root, "docs");

const contractPath = fs.existsSync(path.join(root, "dist/contract.min.js"))
  ? path.join(root, "dist/contract.min.js")
  : path.join(root, "src/contract.js");
const inlineContract = fs.readFileSync(contractPath, "utf8").trim();

const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const stripTags = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const slugify = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const pageHref = (slug, base) => (slug === "overview" ? base : `${base}${slug}/`);

function processHeadings(html) {
  const headings = [];
  const used = new Set();
  const rendered = html.replace(/<(h[23])>([\s\S]*?)<\/\1>/g, (_, tag, inner) => {
    const label = stripTags(inner);
    let id = slugify(label);
    let n = 2;
    while (used.has(id)) id = `${slugify(label)}-${n++}`;
    used.add(id);
    headings.push({ level: tag === "h3" ? 3 : 2, id, label });
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
  return { rendered, headings };
}

function renderSidebar(currentSlug, base) {
  return groups
    .map(
      (group) => `
        <details class="nav-group" open>
          <summary>
            ${escapeHtml(group.name)}
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </summary>
          <div class="nav-links">
            ${group.pages
              .map(
                (p) =>
                  `<a href="${pageHref(p.slug, base)}"${p.slug === currentSlug ? ' class="is-active"' : ""} jsaction="docs.closeMenu">${escapeHtml(p.title)}</a>`,
              )
              .join("\n            ")}
          </div>
        </details>`,
    )
    .join("\n");
}

function renderPage(page, idx, bodyHtml, headings) {
  const isHome = page.slug === "overview";
  const base = isHome ? "./" : "../";
  const prev = allPages[idx - 1];
  const next = allPages[idx + 1];

  const tocHtml = headings
    .map(
      (h) =>
        `<a href="#${h.id}"${h.level === 3 ? ' class="is-sub"' : ""}>${escapeHtml(h.label)}</a>`,
    )
    .join("\n          ");

  const pagerHtml =
    (prev
      ? `<a href="${pageHref(prev.slug, base)}"><small>&larr; Previous</small><span>${escapeHtml(prev.title)}</span></a>`
      : "") +
    (next
      ? `<a class="is-next" href="${pageHref(next.slug, base)}"><small>Next &rarr;</small><span>${escapeHtml(next.title)}</span></a>`
      : "");

  return `<!doctype html>
<html lang="en" data-theme="dark" data-base="${base}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(page.title)} — Nyx</title>
    <meta name="description" content="${escapeHtml(page.description)}" />
    <script>
      (() => {
        const saved = localStorage.getItem("nyx-docs-theme");
        const theme =
          saved || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
        document.documentElement.dataset.theme = theme;
      })();
    </script>
    <script>${inlineContract}</script>
    <link rel="stylesheet" href="${base}assets/docs.css" />
  </head>
  <body jsaction="keydown.escape:docs.closeAll">
    <header class="topbar">
      <div class="top-left">
        <button class="icon-btn menu-btn" aria-label="Toggle navigation" jsaction="docs.toggleMenu">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <a class="brand" href="${base}">Nyx</a>
        <nav class="topnav">
          <a href="${base}"${page.slug !== "playground" && page.slug !== "api" && page.slug !== "wiz" ? ' class="is-current"' : ""}>Docs</a>
          <a href="${pageHref("playground", base)}"${page.slug === "playground" ? ' class="is-current"' : ""}>Playground</a>
          <a href="${pageHref("api", base)}"${page.slug === "api" ? ' class="is-current"' : ""}>API</a>
          <a href="${pageHref("wiz", base)}"${page.slug === "wiz" ? ' class="is-current"' : ""}>Nyx &amp; Wiz</a>
        </nav>
      </div>
      <div class="top-right">
        <button
          class="icon-btn"
          aria-label="Toggle theme"
          title="Toggle light/dark theme"
          jsaction="docs.toggleTheme"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        </button>
        <a class="cta" href="${pageHref("quick-start", base)}">Quick Start &rsaquo;</a>
      </div>
    </header>

    <div class="shell">
      <aside class="sidebar" data-class="is-open:docs.menuOpen">
        <button class="search-trigger" jsaction="docs.openSearch">
          <span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            Search
          </span>
          <span class="kbd">⌘K</span>
        </button>

        <div class="version-row">
          <span class="version-dot">v0.1.0</span>
          <span>ESM · 0 deps</span>
        </div>
${renderSidebar(page.slug, base)}
      </aside>

      <main>
        <article class="content">
          <p class="eyebrow">${escapeHtml(page.group)}</p>
          <h1>${escapeHtml(page.title)}</h1>
${bodyHtml}
          <nav class="pager" aria-label="Page navigation">${pagerHtml}</nav>
        </article>
      </main>

      <aside class="toc" aria-label="On this page">
        <button class="copy-md-btn" id="copy-md-btn" jsaction="docs.copyMarkdown">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
            <rect x="9" y="9" width="13" height="13" />
            <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
          </svg>
          <span id="copy-md-label">Copy as markdown</span>
        </button>
        <h4>On this page</h4>
        <div class="toc-list" id="toc-list">
          ${tocHtml}
        </div>
      </aside>
    </div>

    <div
      class="modal-backdrop"
      data-show="docs.searchOpen"
      hidden
      jsaction="click:docs.backdropClose"
    >
      <div class="modal" role="dialog" aria-modal="true" aria-label="Search documentation">
        <div class="modal-input-row">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            style="color: var(--ink-3)"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            id="search-input"
            type="search"
            placeholder="Search documentation…"
            autocomplete="off"
            jsaction="input:docs.filterSearch; keydown.escape:docs.closeAll"
          />
          <span class="kbd">ESC</span>
        </div>
        <ul class="modal-results" id="search-results"></ul>
      </div>
    </div>

    <script type="module" src="${base}assets/docs.js"></script>
  </body>
</html>
`;
}

// Clean & rebuild docs/
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "assets"), { recursive: true });
fs.copyFileSync(path.join(srcDir, "assets/docs.css"), path.join(outDir, "assets/docs.css"));
fs.copyFileSync(path.join(srcDir, "assets/docs.js"), path.join(outDir, "assets/docs.js"));

const searchIndex = [];

for (let i = 0; i < allPages.length; i++) {
  const page = allPages[i];
  const raw = fs.readFileSync(path.join(srcDir, "pages", `${page.slug}.html`), "utf8").trim();
  const { rendered, headings } = processHeadings(raw);
  const html = renderPage(page, i, rendered, headings);

  const dest =
    page.slug === "overview"
      ? path.join(outDir, "index.html")
      : path.join(outDir, page.slug, "index.html");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, html);

  searchIndex.push({
    slug: page.slug,
    title: page.title,
    group: page.group,
    href: page.slug === "overview" ? "" : `${page.slug}/`,
    text: stripTags(raw).toLowerCase(),
  });
}

fs.writeFileSync(path.join(outDir, "assets/search.json"), JSON.stringify(searchIndex));
console.log(`Built ${allPages.length} static documentation pages in docs/`);
