// The runtime: gives each event the contract heard to the store or the controller it names,
// fetching a controller's code the first time something is asked of it.

import { bind, sweep as sweepBindings } from "./bind";
import { each, sweep as sweepLists } from "./each";
import { stores } from "./registry";

type Heard = [action: string, event: Event, el: Element];

declare global {
  interface Window {
    /** Set by the contract, inline in <head>. */
    __rt?: { queue: Heard[]; run: ((action: string, event: Event, el: Element) => void) | null };
  }
}

/**
 * What stands behind a `jscontroller` element. A method a view names in `jsaction` is called
 * with the element that named it and the event; `connect` runs once the code has arrived,
 * `disconnect` when its root has left the page.
 */
export class Controller {
  private cleanups: Array<() => void> = [];
  private abort: AbortController | null = null;
  private tornDown = false;

  constructor(public root: HTMLElement) {}

  /** Aborted when this controller is torn down; pass to `addEventListener` or `fetch`. */
  protected get signal(): AbortSignal {
    if (!this.abort) {
      this.abort = new AbortController();
      if (this.tornDown) this.abort.abort();
    }
    return this.abort.signal;
  }

  /** The first element owned by this controller marked `jsname="name"` (ignoring nested controllers). */
  ref<T extends HTMLElement = HTMLElement>(name: string): T | null {
    for (const el of this.root.querySelectorAll<T>(`[jsname="${name}"]`)) {
      if (el.closest("[jscontroller]") === this.root) return el;
    }
    return null;
  }

  /** All elements owned by this controller marked `jsname="name"` (ignoring nested controllers). */
  refs<T extends HTMLElement = HTMLElement>(name: string): T[] {
    const found: T[] = [];
    for (const el of this.root.querySelectorAll<T>(`[jsname="${name}"]`)) {
      if (el.closest("[jscontroller]") === this.root) found.push(el);
    }
    return found;
  }

  /** Registers a teardown callback (e.g. an effect stop or event listener removal) run on disconnect. */
  protected cleanup(fn: () => void): void {
    this.cleanups.push(fn);
  }

  connect(): void {}

  disconnect(): void {}

  /** @internal */
  _teardown(): void {
    this.tornDown = true;
    this.abort?.abort();
    for (const fn of this.cleanups.splice(0)) fn();
    this.disconnect();
  }
}

export type Loader = () => Promise<Record<string, unknown>>;

export interface StartOptions {
  /**
   * Ordered folder names to strip when deriving controller names from glob paths
   * (e.g. `["sections", "base", "singleton"]`). Earlier folders win on name collisions.
   * When omitted, each path's filename (without extension) is used.
   */
  folders?: readonly string[];
  /**
   * Custom path-to-controller-name resolver. Return `null` or `undefined` to skip a path.
   * Takes precedence over `folders`.
   */
  resolve?: (path: string) => string | null | undefined;
}

const EXT = /\.[cm]?[jt]sx?$/;

const loaders = new Map<string, Loader>();
const made = new Map<Element, Promise<Controller | null>>();
const watching = new Map<Element, IntersectionObserver>();
const scheduled = new WeakSet<Element>();

function unwatch(root: Element) {
  const observer = watching.get(root);
  if (observer) {
    observer.disconnect();
    watching.delete(root);
  }
}

/** The controller of `root`, its code fetched and itself made the first time it is asked for. */
export function controller(root: Element): Promise<Controller | null> {
  let found = made.get(root);
  if (found) return found;
  unwatch(root);
  const name = root.getAttribute("jscontroller") ?? "";
  const loader = loaders.get(name);
  if (!loader) {
    console.warn(`nyx: no controller is named ${name}`);
    found = Promise.resolve(null);
  } else {
    found = loader()
      .catch((error: unknown) => {
        // Allow retry on subsequent interaction after a transient load failure.
        made.delete(root);
        console.error(`nyx: ${name} could not be loaded`, error);
        return null;
      })
      .then((module) => {
        if (!module) return null;
        const Made = module.default as (new (root: HTMLElement) => Controller) | undefined;
        if (typeof Made !== "function" || !(Made.prototype instanceof Controller)) {
          console.warn(`nyx: ${name} is not a controller`);
          return null;
        }
        if (!root.isConnected) {
          made.delete(root);
          return null;
        }
        let one: Controller | null = null;
        try {
          one = new Made(root as HTMLElement);
          one.connect();
        } catch (error: unknown) {
          console.error(`nyx: ${name} failed to connect`, error);
        }
        return one;
      });
  }
  made.set(root, found);
  return found;
}

/** `cart.open` is a store's action; `toggle` a method of the nearest controller. */
export function run(action: string, event: Event, el: Element): void {
  const dot = action.indexOf(".");
  if (dot > 0) {
    const act = stores[action.slice(0, dot)]?.on?.[action.slice(dot + 1)];
    if (act) act(el as HTMLElement, event);
    else console.warn(`nyx: no store does ${action}`);
    return;
  }
  const root = el.closest("[jscontroller]");
  if (!root) {
    console.warn(`nyx: ${action} is named outside any controller`);
    return;
  }
  void controller(root).then((one) => {
    const method = (one as unknown as Record<string, unknown> | null)?.[action];
    if (typeof method === "function") method.call(one, el, event);
    else if (one) console.warn(`nyx: ${root.getAttribute("jscontroller")} has no ${action}`);
  });
}

function idle(then: () => void) {
  if ("requestIdleCallback" in window) window.requestIdleCallback(then, { timeout: 3000 });
  else setTimeout(then, 1);
}

/** A controller that can't wait for its first event says when it loads: eager, idle, visible. */
function early(root: Element) {
  const when = root.getAttribute("data-load");
  if (when === "eager") {
    void controller(root);
  } else if (when === "idle") {
    if (scheduled.has(root)) return;
    scheduled.add(root);
    idle(() => {
      if (root.isConnected) void controller(root);
    });
  } else if (when === "visible") {
    if (watching.has(root)) return;
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      unwatch(root);
      void controller(root);
    });
    watching.set(root, watch);
    watch.observe(root);
  }
}

/**
 * Binds what `root` holds and starts its lists and its early controllers; what has left the
 * page is let go. Called at the start, and again after a page's content was swapped.
 */
export function scan(root: ParentNode = document): void {
  sweepBindings();
  sweepLists();
  for (const el of watching.keys()) {
    if (!el.isConnected) unwatch(el);
  }
  for (const [el, found] of made) {
    if (el.isConnected) continue;
    made.delete(el);
    void found.then((one) => one?._teardown());
  }
  bind(root);
  each(root);
  const earlySelector = "[jscontroller][data-load]";
  const earlyRoots: Element[] = [...root.querySelectorAll(earlySelector)];
  if (root instanceof Element && root.matches(earlySelector)) earlyRoots.unshift(root);
  for (const el of earlyRoots) {
    if (!made.has(el)) early(el);
  }
}

function registerLoaders(found: Record<string, Loader>, options?: StartOptions) {
  loaders.clear();
  if (options?.resolve) {
    for (const [path, loader] of Object.entries(found)) {
      const name = options.resolve(path);
      if (name && !loaders.has(name)) loaders.set(name, loader);
    }
    return;
  }
  if (options?.folders?.length) {
    for (const folder of options.folders) {
      const needle = `/${folder}/`;
      for (const [path, loader] of Object.entries(found)) {
        const at = path.lastIndexOf(needle);
        if (at < 0) continue;
        const name = path.slice(at + needle.length).replace(EXT, "");
        if (name && !loaders.has(name)) loaders.set(name, loader);
      }
    }
    return;
  }
  for (const [path, loader] of Object.entries(found)) {
    const slash = path.lastIndexOf("/");
    const name = (slash < 0 ? path : path.slice(slash + 1)).replace(EXT, "");
    if (name && !loaders.has(name)) loaders.set(name, loader);
  }
}

/**
 * Starts the runtime: registers controller loaders (e.g. from `import.meta.glob` or a plain
 * name-to-loader map), hands dispatch from the inline contract to the runtime, replays queued
 * events in order, and scans the document.
 */
export function start(found: Record<string, Loader> = {}, options?: StartOptions): void {
  registerLoaders(found, options);
  const rt = window.__rt;
  if (!rt) {
    console.error("nyx: the contract is not on the page, so no action can be heard");
    return;
  }
  rt.run = run;
  // what was done before this code arrived, in the order it was done
  for (const [action, event, el] of rt.queue.splice(0)) run(action, event, el);
  scan();
}
