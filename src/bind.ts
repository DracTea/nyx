// What a view binds to a value: data-text, data-show, data-class, data-attr, data-style.

import { value } from "./registry";
import { effect } from "./signals";

const BOUND = "[data-text],[data-show],[data-class],[data-attr],[data-style]";

const bound = new Map<Element, Array<() => void>>();

/** `is-open:cart.open is-full:cart.full`: each name and the value that decides it. */
function pairs(spec: string | undefined): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  const trimmed = spec?.trim();
  if (!trimmed) return found;
  for (const one of trimmed.split(/\s+/)) {
    const cut = one.lastIndexOf(":");
    if (cut > 0) found.push([one.slice(0, cut), one.slice(cut + 1)]);
  }
  return found;
}

function follow(el: HTMLElement, item?: () => Record<string, unknown>): Array<() => void> {
  const { text, show } = el.dataset;
  const stops: Array<() => void> = [];
  if (text !== undefined) {
    stops.push(
      effect(() => {
        const next = String(value(text, el, item) ?? "");
        if (el.textContent !== next) el.textContent = next;
      }),
    );
  }
  if (show !== undefined) {
    stops.push(
      effect(() => {
        const hide = !value(show, el, item);
        if (el.hidden !== hide) el.hidden = hide;
      }),
    );
  }
  for (const [name, path] of pairs(el.dataset.class)) {
    stops.push(effect(() => void el.classList.toggle(name, Boolean(value(path, el, item)))));
  }
  for (const [name, path] of pairs(el.dataset.attr)) {
    stops.push(
      effect(() => {
        const now = value(path, el, item);
        if (now === null || now === undefined || now === false) el.removeAttribute(name);
        else {
          const attr = now === true ? "" : String(now);
          if (el.getAttribute(name) !== attr) el.setAttribute(name, attr);
        }
        // a field someone typed in no longer follows its attribute: what it shows is set too
        if (
          name === "value" &&
          (el instanceof HTMLInputElement ||
            el instanceof HTMLTextAreaElement ||
            el instanceof HTMLSelectElement)
        ) {
          const next = String(now ?? "");
          if (el.value !== next) el.value = next;
        }
        // the same of a box or a radio someone clicked: what is ticked is set, not only its default
        if (name === "checked" && el instanceof HTMLInputElement) {
          const next = Boolean(now);
          if (el.checked !== next) el.checked = next;
        }
      }),
    );
  }
  for (const [name, path] of pairs(el.dataset.style)) {
    stops.push(
      effect(() => {
        const now = value(path, el, item);
        if (now === null || now === undefined || now === "") el.style.removeProperty(name);
        else el.style.setProperty(name, String(now));
      }),
    );
  }
  return stops;
}

/**
 * Binds `root` and what it holds, once: what is bound already is left as it is, so a page
 * can be scanned again after a part of it was swapped. In a list's row, `item` reads its item.
 */
export function bind(root: ParentNode, item?: () => Record<string, unknown>): void {
  const found: Element[] = [...root.querySelectorAll(BOUND)];
  if (root instanceof Element && root.matches(BOUND)) found.unshift(root);
  for (const el of found) {
    if (!bound.has(el)) bound.set(el, follow(el as HTMLElement, item));
  }
}

function release(el: Element) {
  for (const stop of bound.get(el) ?? []) stop();
  bound.delete(el);
}

/** Stops the bindings of `root` and of what it holds: a row leaving its list. */
export function unbind(root: Element): void {
  release(root);
  for (const el of root.querySelectorAll(BOUND)) release(el);
}

/** Stops the bindings of what is no longer on the page. */
export function sweep(): void {
  for (const el of bound.keys()) if (!el.isConnected) release(el);
}
