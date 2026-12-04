import { expect, test } from "vite-plus/test";
import { batch, computed, effect, signal } from "./signals";

test("an effect runs at once and again when what it read is set", () => {
  const count = signal(1);
  const seen: number[] = [];
  effect(() => seen.push(count()));
  count.set(2);
  count.set(2);
  count.set(3);
  expect(seen).toEqual([1, 2, 3]);
});

test("a stopped effect is not run again", () => {
  const count = signal(1);
  const seen: number[] = [];
  const stop = effect(() => seen.push(count()));
  stop();
  count.set(2);
  expect(seen).toEqual([1]);
});

test("an effect follows only what it read the last time it ran", () => {
  const useB = signal(false);
  const a = signal("a");
  const b = signal("b");
  const seen: string[] = [];
  effect(() => seen.push(useB() ? b() : a()));
  b.set("b2");
  expect(seen).toEqual(["a"]);
  useB.set(true);
  a.set("a2");
  expect(seen).toEqual(["a", "b2"]);
  b.set("b3");
  expect(seen).toEqual(["a", "b2", "b3"]);
});

test("a computed value follows its signals and tells its own readers once per change", () => {
  const items = signal([1, 2]);
  const count = computed(() => items().length);
  const any = computed(() => count() > 0);
  const seen: Array<[number, boolean]> = [];
  effect(() => seen.push([count(), any()]));
  items.set([3, 4]);
  expect(seen).toEqual([[2, true]]);
  items.set([]);
  expect(seen[seen.length - 1]).toEqual([0, false]);
});

test("an effect setting a signal another effect reads is followed in the same call", () => {
  const price = signal(100);
  const text = signal("");
  effect(() => text.set(`${price()} ct`));
  const seen: string[] = [];
  effect(() => seen.push(text()));
  price.set(250);
  expect(seen).toEqual(["100 ct", "250 ct"]);
});

test("an effect inside an effect keeps its own readings", () => {
  const outer = signal(0);
  const inner = signal(0);
  const seen: string[] = [];
  effect(() => {
    outer();
    effect(() => seen.push(`inner ${inner()}`));
    seen.push("outer");
  });
  inner.set(1);
  expect(seen).toEqual(["inner 0", "outer", "inner 1"]);
});

test("batch coalesces multiple signal writes into a single effect run", () => {
  const first = signal("Ada");
  const last = signal("Lovelace");
  const seen: string[] = [];
  effect(() => seen.push(`${first()} ${last()}`));
  expect(seen).toEqual(["Ada Lovelace"]);

  const result = batch(() => {
    first.set("Grace");
    last.set("Hopper");
    return "ok";
  });
  expect(result).toBe("ok");
  expect(seen).toEqual(["Ada Lovelace", "Grace Hopper"]);
});
