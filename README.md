# Nyx

A tiny, Wiz-inspired runtime for server-rendered pages: an inline event contract (~0.42 kB gzip), lazily loaded controllers, synchronous signals, named stores, and declarative bindings.

- **Zero hydration** — HTML arrives complete from your server or SSG.
- **Zero dependencies** — ~450 lines of TypeScript, pure ESM.
- **No lost early clicks** — a tiny inline script in `<head>` captures `click`, `submit`, `input`, `change`, and `keydown`, queues events until the runtime loads, and replays them in order.
- **Interaction-driven code loading** — controllers are dynamically imported on first interaction (or via `data-load="eager|idle|visible"`).

## Install

```bash
npm install @jogile/nyx
```

## Quick start

### 1. Inline the event contract in `<head>`

Inline `@jogile/nyx/contract.min` (or `@jogile/nyx/contract`) as a classic `<script>` before first paint:

```html
<head>
  <script>
    /* contents of @jogile/nyx/contract.min */
  </script>
  <script type="module" src="/main.js"></script>
</head>
```

### 2. Start the runtime

```ts
import { start } from "@jogile/nyx";
import "./stores/cart";

// Auto-resolves each file by basename (e.g. "./components/disclosure.ts" -> "disclosure")
start(import.meta.glob("./components/**/*.ts"));
```

Need folder precedence or custom naming? Pass `folders` or `resolve`:

```ts
start(import.meta.glob("./components/**/*.ts"), {
  folders: ["sections", "base", "singleton"],
});
```

Or pass an explicit map:

```ts
start({
  disclosure: () => import("./components/disclosure.js"),
});
```

### 3. Write a store (for shared state & instant actions)

```ts
import { computed, signal, store } from "@jogile/nyx";

const open = signal(false);
const count = signal(0);
const any = computed(() => count() > 0);

export const cart = store("cart", {
  open,
  count,
  any,
  on: {
    open: () => open.set(true),
    close: () => open.set(false),
  },
});
```

### 4. Write a lazy controller

```ts
import { Controller } from "@jogile/nyx";

export default class Disclosure extends Controller {
  private open = false;

  connect() {
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && this.open) this.toggle();
      },
      { signal: this.signal },
    );
  }

  toggle() {
    this.open = !this.open;
    this.root.classList.toggle("is-open", this.open);
    const panel = this.ref("panel");
    if (panel) panel.hidden = !this.open;
  }
}
```

### 5. Wire it up in HTML

```html
<button jsaction="cart.open">
  Cart <span data-text="cart.count" data-show="cart.any" hidden>0</span>
</button>

<div jscontroller="disclosure">
  <button jsaction="toggle">Details</button>
  <div jsname="panel" hidden>...</div>
</div>
```

## Exports

| Subpath                           | Contents                                           |
| --------------------------------- | -------------------------------------------------- |
| `@jogile/nyx`                     | Full public API barrel                             |
| `@jogile/nyx/core`                | `Controller`, `start`, `scan`, `controller`, `run` |
| `@jogile/nyx/signals`             | `signal`, `computed`, `effect`, `batch`            |
| `@jogile/nyx/registry`            | `store`, `stores`, `value`                         |
| `@jogile/nyx/bind`                | `bind`, `unbind`, `sweep`                          |
| `@jogile/nyx/each`                | `each`, `sweep`                                    |
| `@jogile/nyx/contract`            | Readable inline event contract (`contract.js`)     |
| `@jogile/nyx/contract.min`        | Minified inline event contract (`contract.min.js`) |
| `@jogile/nyx/contract.sha256`     | CSP hash (`sha256-…`) for `contract.js`            |
| `@jogile/nyx/contract.min.sha256` | CSP hash (`sha256-…`) for `contract.min.js`        |

## License

MIT
