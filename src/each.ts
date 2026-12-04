// <template data-each="cart.lines" data-key="key">: one copy of the template per item, kept by
// its key, so a line whose quantity changed is the same element with a new number in it.

import { bind, unbind } from "./bind";
import { value } from "./registry";
import { effect, signal, type Signal } from "./signals";

type Item = Record<string, unknown>;
type Row = { node: HTMLElement; item: Signal<Item> };

const lists = new Map<HTMLTemplateElement, () => void>();

function follow(template: HTMLTemplateElement): () => void {
  const path = template.dataset.each ?? "";
  const key = template.dataset.key ?? "key";
  const rows = new Map<string, Row>();

  const stop = effect(() => {
    const items = (value(path, template) as Item[] | undefined) ?? [];
    const kept = new Set<string>();
    let after: ChildNode = template;
    for (const item of items) {
      const id = String(item[key]);
      kept.add(id);
      let row = rows.get(id);
      if (row) {
        row.item.set(item);
      } else {
        const pattern = template.content.firstElementChild;
        if (!pattern) return;
        const node = pattern.cloneNode(true) as HTMLElement;
        // what a row's action reads to know which item it is
        node.dataset.key = id;
        const held = signal(item);
        row = { node, item: held };
        rows.set(id, row);
        bind(node, held);
      }
      // in the list's order, moving only what is out of place
      if (after.nextSibling !== row.node) after.after(row.node);
      after = row.node;
    }
    for (const [id, row] of rows) {
      if (kept.has(id)) continue;
      unbind(row.node);
      row.node.remove();
      rows.delete(id);
    }
  });

  return () => {
    stop();
    for (const row of rows.values()) {
      unbind(row.node);
      row.node.remove();
    }
  };
}

/** Starts every list under `root` that isn't started. */
export function each(root: ParentNode): void {
  const selector = "template[data-each]";
  const found: HTMLTemplateElement[] = [...root.querySelectorAll<HTMLTemplateElement>(selector)];
  if (root instanceof HTMLTemplateElement && root.matches(selector)) found.unshift(root);
  for (const template of found) {
    if (!lists.has(template)) lists.set(template, follow(template));
  }
}

/** Stops the lists whose template is no longer on the page. */
export function sweep(): void {
  for (const [template, stop] of lists) {
    if (template.isConnected) continue;
    stop();
    lists.delete(template);
  }
}
