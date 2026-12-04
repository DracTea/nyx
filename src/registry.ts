// The stores, by the name a view calls them, and how a view's word is looked up in them.

/** What a view's `jsaction` may call: the element that named it, and the event. */
export type Action = (el: HTMLElement, event: Event) => void;

/** A store offers values to read (signals) and, under `on`, what a view may do. */
export type Store = { on?: Record<string, Action> } & Record<string, unknown>;

export const stores: Record<string, Store> = {};

export function store<T extends Store>(name: string, value: T): T {
  stores[name] = value;
  return value;
}

const warned = new Set<string>();

/**
 * What a view named: `cart.count`, `!cart.any`, or in a list's row a field of its item
 * (`qty`). A view never computes; `!` is the one thing it may say besides a name.
 */
export function value(path: string, el: Element, item?: () => Record<string, unknown>): unknown {
  const not = path.startsWith("!");
  const name = not ? path.slice(1) : path;
  const dot = name.indexOf(".");
  let found: unknown;
  if (dot < 0) {
    found = item?.()[name];
  } else {
    const from = stores[name.slice(0, dot)];
    const key = name.slice(dot + 1);
    if (!from || !(key in from)) {
      // a misspelt name would otherwise be an empty page with nothing to say why
      if (!warned.has(name)) console.warn(`nyx: nothing is named ${name}`);
      warned.add(name);
    } else {
      found = from[key];
      // a signal is read by calling it; one that takes the element answers for that element
      if (typeof found === "function") found = found.length > 0 ? found(el) : found();
    }
  }
  return not ? !found : found;
}
