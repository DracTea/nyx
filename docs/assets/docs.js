// Self-contained Nyx runtime powering the documentation site & live playground
let current = null;
const signal = (v) => {
  const r = new Set();
  const f = () => {
    if (current) {
      r.add(current);
      current.d.add(r);
    }
    return v;
  };
  f.set = (n) => {
    if (Object.is(n, v)) return;
    v = n;
    for (const x of Array.from(r)) if (x.l) exec(x);
  };
  return f;
};
const exec = (run) => {
  for (const s of run.d) s.delete(run);
  run.d.clear();
  const prev = current;
  current = run;
  try {
    run.fn();
  } finally {
    current = prev;
  }
};
const effect = (fn) => {
  const run = { fn, d: new Set(), l: true };
  exec(run);
  return () => {
    run.l = false;
    for (const s of run.d) s.delete(run);
  };
};
const computed = (fn) => {
  const s = signal(undefined);
  effect(() => s.set(fn()));
  return () => s();
};

const stores = {};
const val = (path, el, item) => {
  const not = path.startsWith("!");
  const name = not ? path.slice(1) : path;
  const dot = name.indexOf(".");
  let out = dot < 0 ? item?.()[name] : stores[name.slice(0, dot)]?.[name.slice(dot + 1)];
  if (typeof out === "function") out = out.length > 0 ? out(el) : out();
  return not ? !out : out;
};
const bindNode = (root, item) => {
  const els = [...root.querySelectorAll("[data-text],[data-show],[data-class]")];
  if (root instanceof Element && root.matches("[data-text],[data-show],[data-class]"))
    els.unshift(root);
  for (const el of els) {
    if (el.dataset.text !== undefined)
      effect(() => {
        const next = String(val(el.dataset.text, el, item) ?? "");
        if (el.textContent !== next) el.textContent = next;
      });
    if (el.dataset.show !== undefined)
      effect(() => {
        const hide = !val(el.dataset.show, el, item);
        if (el.hidden !== hide) el.hidden = hide;
      });
    if (el.dataset.class)
      for (const pair of el.dataset.class.trim().split(/\s+/)) {
        const i = pair.indexOf(":");
        if (i > 0)
          effect(() =>
            el.classList.toggle(pair.slice(0, i), Boolean(val(pair.slice(i + 1), el, item))),
          );
      }
  }
};
const startEach = (tpl) => {
  const path = tpl.dataset.each;
  const keyField = tpl.dataset.key || "key";
  const rows = new Map();
  effect(() => {
    const items = val(path, tpl) || [];
    const kept = new Set();
    let after = tpl;
    for (const item of items) {
      const id = String(item[keyField]);
      kept.add(id);
      let row = rows.get(id);
      if (row) row.item.set(item);
      else {
        const node = tpl.content.firstElementChild.cloneNode(true);
        node.dataset.key = id;
        const held = signal(item);
        row = { node, item: held };
        rows.set(id, row);
        bindNode(node, held);
      }
      if (after.nextSibling !== row.node) after.after(row.node);
      after = row.node;
    }
    for (const [id, row] of rows) {
      if (!kept.has(id)) {
        row.node.remove();
        rows.delete(id);
      }
    }
  });
};

// Search index fetched lazily on first Cmd+K / click
const base = document.documentElement.dataset.base || "./";
let searchIndex = null;
const searchResults = document.getElementById("search-results");

const renderResults = (q = "") => {
  if (!searchIndex || !searchResults) return;
  const term = q.trim().toLowerCase();
  const matches = term
    ? searchIndex.filter((i) => i.title.toLowerCase().includes(term) || i.text.includes(term))
    : searchIndex;
  searchResults.innerHTML = matches.length
    ? matches
        .map(
          (m) =>
            `<li><a href="${base}${m.href}" jsaction="docs.closeAll"><span>${m.title}</span><small>${m.group}</small></a></li>`,
        )
        .join("")
    : `<li class="modal-empty">No matching pages.</li>`;
};

const ensureIndex = async () => {
  if (searchIndex) return;
  try {
    const res = await fetch(`${base}assets/search.json`);
    searchIndex = await res.json();
  } catch {
    searchIndex = [];
  }
};

// Convert current article to clean Markdown
const inlineMd = (node) => {
  if (node.nodeType === 3) return node.textContent.replace(/\s+/g, " ");
  if (node.nodeType !== 1) return "";
  const tag = node.tagName;
  const inner = [...node.childNodes].map(inlineMd).join("");
  if (tag === "CODE") return `\`${node.textContent}\``;
  if (tag === "STRONG" || tag === "B") return `**${inner.trim()}**`;
  if (tag === "A") return `[${inner.trim()}](${node.getAttribute("href") || ""})`;
  return inner;
};

const articleToMarkdown = (root) => {
  const out = [];
  for (const child of root.children) {
    if (child.classList.contains("eyebrow") || child.classList.contains("pager")) continue;
    const tag = child.tagName;
    if (tag === "H1") out.push(`# ${child.textContent.trim()}`);
    else if (tag === "H2") out.push(`\n## ${child.textContent.trim()}`);
    else if (tag === "H3") out.push(`\n### ${child.textContent.trim()}`);
    else if (tag === "P") out.push(inlineMd(child).trim());
    else if (tag === "UL" || tag === "OL") {
      const items = [...child.children].map(
        (li, i) => `${tag === "OL" ? `${i + 1}.` : "-"} ${inlineMd(li).trim()}`,
      );
      out.push(items.join("\n"));
    } else if (child.classList.contains("code-wrap")) {
      const lang = child.querySelector(".code-head span")?.textContent.trim() || "";
      const code = child.querySelector("pre")?.textContent.trim() || "";
      out.push(`\`\`\`${lang}\n${code}\n\`\`\``);
    } else if (child.classList.contains("note")) {
      out.push(`> ${inlineMd(child).trim()}`);
    } else if (child.classList.contains("scroll")) {
      const rows = [...child.querySelectorAll("tr")].map((tr) =>
        [...tr.children].map((td) => inlineMd(td).trim()),
      );
      if (rows.length) {
        out.push(`| ${rows[0].join(" | ")} |`);
        out.push(`| ${rows[0].map(() => "---").join(" | ")} |`);
        for (const r of rows.slice(1)) out.push(`| ${r.join(" | ")} |`);
      }
    }
  }
  return (
    out
      .join("\n\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() + "\n"
  );
};

// Docs store
const menuOpen = signal(false);
const searchOpen = signal(false);
stores.docs = {
  menuOpen,
  searchOpen,
  on: {
    toggleMenu: () => menuOpen.set(!menuOpen()),
    closeMenu: () => menuOpen.set(false),
    openSearch: async () => {
      searchOpen.set(true);
      const input = document.getElementById("search-input");
      if (input) {
        input.value = "";
        queueMicrotask(() => input.focus());
      }
      await ensureIndex();
      renderResults("");
    },
    filterSearch: (el) => renderResults(el.value),
    backdropClose: (el, ev) => {
      if (ev.target === el) searchOpen.set(false);
    },
    closeAll: () => {
      searchOpen.set(false);
      menuOpen.set(false);
    },
    toggleTheme: () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("nyx-docs-theme", next);
    },
    copy: (el) => {
      const code = el.closest(".code-wrap")?.querySelector("pre")?.textContent ?? "";
      navigator.clipboard?.writeText(code.trim());
      el.textContent = "Copied";
      el.classList.add("is-copied");
      setTimeout(() => {
        el.textContent = "Copy";
        el.classList.remove("is-copied");
      }, 1400);
    },
    copyMarkdown: (el) => {
      const article = document.querySelector("article.content");
      if (!article) return;
      navigator.clipboard?.writeText(articleToMarkdown(article));
      const label = document.getElementById("copy-md-label");
      if (label) label.textContent = "Copied markdown";
      el.classList.add("is-copied");
      setTimeout(() => {
        if (label) label.textContent = "Copy as markdown";
        el.classList.remove("is-copied");
      }, 1600);
    },
  },
};

// Playground store (active on /playground/)
let nextId = 3;
const lines = signal([
  { key: "1", title: "Inline contract (0.43 kB)" },
  { key: "2", title: "Signals + bindings" },
]);
const count = computed(() => lines().length);
const any = computed(() => count() > 0);
stores.demo = {
  lines,
  count,
  any,
  on: {
    add: () => {
      const id = String(nextId++);
      lines.set([...lines(), { key: id, title: `Lazy controller #${id}` }]);
    },
    remove: (el) => {
      const key = el.closest("[data-key]")?.dataset.key;
      lines.set(lines().filter((l) => l.key !== key));
    },
    clear: () => lines.set([]),
  },
};

// Playground controller (faq)
const controllers = new WeakMap();
const run = (action, event, el) => {
  const dot = action.indexOf(".");
  if (dot > 0) {
    stores[action.slice(0, dot)]?.on?.[action.slice(dot + 1)]?.(el, event);
    return;
  }
  const root = el.closest("[jscontroller]");
  if (!root) return;
  let inst = controllers.get(root);
  if (!inst && root.getAttribute("jscontroller") === "faq") {
    inst = {
      open: false,
      toggle() {
        this.open = !this.open;
        const panel = [...root.querySelectorAll('[jsname="panel"]')].find(
          (n) => n.closest("[jscontroller]") === root,
        );
        if (panel) panel.hidden = !this.open;
      },
    };
    controllers.set(root, inst);
  }
  inst?.[action]?.(el, event);
};

// Connect to inline contract & replay queued events
if (window.__rt) {
  window.__rt.run = run;
  for (const [a, ev, el] of window.__rt.queue.splice(0)) run(a, ev, el);
}
bindNode(document);
document.querySelectorAll("template[data-each]").forEach(startEach);

// Cmd/Ctrl+K shortcut
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    void stores.docs.on.openSearch();
  }
});

// Scroll-spy for current page's ON THIS PAGE TOC
const headings = [...document.querySelectorAll("article.content h2[id], article.content h3[id]")];
const tocLinks = [...document.querySelectorAll("#toc-list a")];
if (headings.length && tocLinks.length) {
  const setToc = (id) => {
    for (const a of tocLinks) a.classList.toggle("is-active", a.getAttribute("href") === `#${id}`);
  };
  setToc(headings[0].id);
  const spy = new IntersectionObserver(
    (entries) => {
      const vis = entries.find((e) => e.isIntersecting);
      if (vis) setToc(vis.target.id);
    },
    { rootMargin: "-12% 0px -75% 0px" },
  );
  headings.forEach((h) => spy.observe(h));
}
