export const groups = [
  {
    name: "Getting Started",
    pages: [
      {
        slug: "overview",
        title: "Overview",
        description:
          "Nyx is a tiny Wiz-inspired runtime for server-rendered pages: an inline event contract, lazily loaded controllers, stores, signals, and declarative bindings.",
      },
      {
        slug: "how",
        title: "How it works",
        description:
          "From server-rendered HTML to interactive state updates in six steps, with zero hydration work on load.",
      },
      {
        slug: "quick-start",
        title: "Quick start",
        description:
          "Install @jogile/nyx, inline the 0.43 kB contract in <head>, and start wiring views in minutes.",
      },
      {
        slug: "playground",
        title: "Live playground",
        description:
          "Interactive store, keyed list, and scoped controller demos powered by Nyx itself.",
      },
    ],
  },
  {
    name: "Core Concepts",
    pages: [
      {
        slug: "contract",
        title: "The contract",
        description:
          "The 0.43 kB gzipped inline script that captures events before first paint and queues them until the runtime loads.",
      },
      {
        slug: "actions",
        title: "Actions",
        description:
          "How jsaction routes dotted store actions synchronously and bare actions to lazy controllers.",
      },
      {
        slug: "controllers",
        title: "Controllers",
        description:
          "Lazy-loaded Controller classes with scoped ref/refs, automatic cleanup(), and data-load triggers.",
      },
      {
        slug: "lifecycle",
        title: "Lifecycle",
        description:
          "Booting with start() and sweeping/re-binding after partial DOM swaps with scan().",
      },
    ],
  },
  {
    name: "Reactivity",
    pages: [
      {
        slug: "stores",
        title: "Stores",
        description:
          "Named reactive stores holding signals, computed values, element-scoped getters, and actions.",
      },
      {
        slug: "signals",
        title: "Signals & batch",
        description:
          "DOM-free synchronous signals, computed values, effects, and batch() coalescing.",
      },
      {
        slug: "bindings",
        title: "Bindings",
        description:
          "Declarative data-text, data-show, data-class, data-attr, and data-style bindings.",
      },
      {
        slug: "lists",
        title: "Keyed lists",
        description:
          "Keyed <template data-each> list reconciliation preserving DOM nodes, focus, and transitions.",
      },
    ],
  },
  {
    name: "Reference",
    pages: [
      {
        slug: "attributes",
        title: "Attributes",
        description: "Complete reference of every HTML attribute understood by Nyx.",
      },
      {
        slug: "api",
        title: "API reference",
        description: "TypeScript API reference for @jogile/nyx and its subpath exports.",
      },
      {
        slug: "messages",
        title: "Console messages",
        description: "Diagnostic nyx: warnings and errors logged for markup or loader mistakes.",
      },
      {
        slug: "wiz",
        title: "Nyx & Wiz",
        description: "How Nyx compares to Google's Wiz framework and JsAction.",
      },
    ],
  },
];

export const allPages = groups.flatMap((g) => g.pages.map((p) => ({ ...p, group: g.name })));
