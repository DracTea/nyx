# 01 — Fixes and additions found while planning the apanel-dev migration (Alpine → nyx)

2026-12-04 · **Status: DONE (0.2.0 ready)**

apanel-dev's site (`frontend/`, 12 components, 10 templates, a Swup router, a Liquid page-builder preview that
patches the live DOM) is moving from a CSP Alpine fork to nyx. Reading nyx 0.1.0 against what that site needs
turned up four bugs, one minor robustness issue, and two additions. Everything here is nyx-side; the site's own
migration is planned separately in apanel-dev.

Status words: `FREE` ready · `IN-PROGRESS` · `DONE` (change + named tests pass) · `PENDING (reason)` ·
`DEFERRED (reason)`.

---

## Decisions (owner confirms before implementation)

| #      | Question                                                          | Options                                                                                                                                                                                  | Recommendation                                                                                                                                                |
| ------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D1** | How a `computed()` is stopped (T3)                                | **A.** The returned signal gets a `stop()` method: `this.cleanup(total.stop)`. **B.** Lazy computed: subscribes to its sources only while an effect reads it, drops them when none does. | **A**: about 3 lines, explicit, matches `effect()` returning its stop. B is more code and turns a computed read outside an effect into a recompute each time. |
| **D2** | What a throwing effect does to the others on the same signal (T5) | **A.** Run every effect, then report each error with `reportError()` (falls back to `console.error`). **B.** Run every effect, rethrow the first error from `set()`. **C.** Leave as is. | **A**: one bad binding must not freeze the rest of the page, and `set()` callers (store actions) never have to catch.                                         |
| **D3** | Name of the teardown signal on `Controller` (T6)                  | `signal` · `abort` · `lifetime`                                                                                                                                                          | **`signal`**: it is what `addEventListener(…, { signal })` and `fetch(…, { signal })` call it.                                                                |
| **D4** | How the contract's CSP hash ships (T7)                            | **A.** `dist/contract.min.sha256` (one line, `sha256-<base64>`), exported as `@jogile/nyx/contract.min.sha256`. **B.** Only documented in the README per release.                        | **A**: a server reads it next to the script, and a test can compare both; a README value goes stale silently.                                                 |

---

## Tasks

### T1 — `scan(root)` misses `root` itself when it is an early controller · `DONE`

`scan()` finds early controllers with `root.querySelectorAll("[jscontroller][data-load]")` (`src/core.ts:194`),
which never matches `root`. `bind()` already handles the root (`root.matches(BOUND)`), so `scan(section)` binds a
section's attributes but never starts the section's own `data-load` controller. `each(root)` (`src/each.ts`) has
the same gap for a `root` that is itself a `template[data-each]`.

Where apanel-dev hits it: after the Liquid preview patches a section, or a popup is inserted, the natural call is
`scan(thatElement)`.

- Fix: in both, check `root instanceof Element && root.matches(selector)` first, as `bind()` does.
- Test: `scan(el)` where `el` is `<section jscontroller="x" data-load="eager">` connects `x` once; a second
  `scan(el)` does not connect it again.

### T2 — an error in `connect()` is treated as a failed import · `DONE`

`one.connect()` runs inside the loader's `.then`, so its exception lands in the `.catch` meant for the import
(`src/core.ts:114-117`): it logs "could not be loaded", deletes the `made` entry and resolves `null`. The next click
(or the next `scan()` for `data-load="eager"`, which re-runs `early()` for anything not in `made`) builds a
**second** instance and calls `connect()` again, on a root the first one may already have attached listeners,
timers or third-party widgets to.

- Fix: only the import is retryable. Construct and connect in their own `try`. On a throw, log
  `nyx: <name> failed to connect` with the error, keep the entry in `made` (so it is not retried and is torn down by
  the next sweep), and resolve `one` if construction succeeded (or `null` if the constructor itself threw).
- Keep: the existing test "a controller that fails to load can be retried on the next interaction" must still pass
  unchanged (that is an import failure).
- Test: a controller whose `connect()` throws is constructed once across two clicks and two `scan()` calls, and the
  log names connect, not loading.

### T3 — `computed()` cannot be stopped · `DONE`

`computed()` (`src/signals.ts:88`) creates an effect and discards its stop. At module level (a store) that is fine;
created in a controller's `connect()`, it stays subscribed to store signals after `disconnect()`, so every page
visit leaks one more effect that keeps recomputing.

- Fix (D1-A): `ReadonlySignal<T> & { stop(): void }`, where `stop` is the inner effect's stop function. The
  `ReadonlySignal` type stays callable, so existing stores are unaffected.
- Docs: the controllers and signals pages say a computed made in a controller goes to `this.cleanup(c.stop)`.
- Test: after `stop()`, setting the source no longer runs the computed's function.

### T4 — `data-class` / `data-attr` / `data-style` cut a pair at the first `:` · `DONE`

`pairs()` (`src/bind.ts:16`) uses `indexOf(":")`, so a name that contains a colon cannot be bound:
`data-class="on:menu:ui.menu"` reads as class `on`, path `menu:ui.menu`. apanel-dev's classes `on:menu`,
`on:scroll`, `on:expand` are exactly this shape. A value path never contains `:` (it is `store.key`, `!store.key`
or a row field), so cutting at the **last** colon is always right.

- Fix: `lastIndexOf(":")`.
- Test: `data-class="on:menu:ui.open"` toggles the class `on:menu`; `data-attr="aria-expanded:ui.open"` is
  unchanged.

### T5 — a throwing effect stops the other effects of the same `set()` · `DONE`

`signal.set()` runs its readers in a loop (`src/signals.ts:51`). If one throws, the loop is left, and the
remaining bindings on that signal show stale values until the next set. `flush()` (after `batch`) has the same
shape.

- Fix (D2-A): wrap each `execute(run)` in the set loop and in `flush()`; report a caught error with
  `if (typeof globalThis.reportError === "function") globalThis.reportError(e); else console.error(e);` and go on.
- Test: two effects on one signal, the first throws; after `set()`, the second has run and the error was
  reported.

### T6 — `Controller.signal`: an AbortSignal aborted at teardown · `DONE`

8 of apanel-dev's 12 components create an `AbortController` only to remove their listeners and stop in-flight work
in `destroy()`. With a signal on the base class, that becomes `{ signal: this.signal }`, with no field and no
`disconnect()`.

- Add: a private `AbortController` created lazily on first read of `protected get signal(): AbortSignal`;
  `_teardown()` marks torn down and aborts it **before** running the cleanups and `disconnect()`, so a `fetch` or
  `await` that finishes during teardown sees `signal.aborted` (and first reading `this.signal` after teardown still
  returns an aborted signal).
- Docs: the controllers and lifecycle pages and the README's "write a lazy controller" example use it.
- Test: a listener added with `{ signal: this.signal }` no longer fires after the root is removed and `scan()`
  ran; `signal.aborted` is already `true` inside `disconnect()`.

### T7 — ship the contract's CSP hash · `DONE`

A page that inlines the contract under a `script-src` without `'unsafe-inline'` needs `'sha256-…'` of the exact
script text. Today every consumer recomputes it by hand after each nyx release.

- Add: `scripts/hash-contract.mjs` (Node `crypto`, no dependency) writes `dist/contract.min.sha256` and
  `dist/contract.sha256` after `vp pack`. `build` becomes `vp pack && node scripts/hash-contract.mjs` and
  `prepublishOnly` runs `vp check && vp test run && pnpm build`; add both files to `exports`
  (`./contract.min.sha256`, `./contract.sha256`).
- Docs: the contract page shows where the hash goes in a CSP and says the script must be inlined byte for byte
  (no trailing newline added by the template).
- Test: a vitest that hashes `src/contract.js` the way the script does and checks it against
  `dist/contract.sha256` when `dist` exists (skip otherwise).

### T8 — release · `DONE`

- `vp check`, `vp test run`, `vp pack` (the `prepublishOnly` chain) green.
- Version **0.2.0**: T3 changes `computed()`'s type and T6 adds API.
- docs rebuilt (`pnpm docs:build`).
- Note for apanel-dev: its `pnpm-workspace.yaml` holds packages for 7 days (`minimumReleaseAge`). Until the
  release is 7 days old, apanel-dev uses `link:` to this folder or an exclusion for `@jogile/nyx@0.2.0`.

---

## Considered and left out

- **Bindings to a controller's own state** (Alpine's `:class="{ 'is-sent': sent }"`). In apanel-dev only three
  places need it (form sent/disabled, carousel prev/next disabled, the 2D/3D plan toggle), each a one-line
  `classList.toggle` / `toggleAttribute` in the controller. Views keep reading stores only.
- **A MutationObserver.** Not adding one: `scan()` after a swap is the design, and apanel-dev's three DOM
  writers (Swup, the popup dialog, the Liquid preview) each have one place to call it.
- **More contract events** (`focusout`, `pointerdown`, …). Nothing in apanel-dev needs them; hover and pointer
  work stays inside controllers, on listeners they add with `this.signal`.
