import { expect, test, vi } from "vite-plus/test";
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

test("stopping a computed stops recomputing on source changes", () => {
  const source = signal(1);
  let runs = 0;
  const doubled = computed(() => {
    runs++;
    return source() * 2;
  });
  expect(doubled()).toBe(2);
  expect(runs).toBe(1);

  source.set(2);
  expect(doubled()).toBe(4);
  expect(runs).toBe(2);

  doubled.stop();
  source.set(3);
  expect(doubled()).toBe(4);
  expect(runs).toBe(2);
});

test("a throwing effect does not stop sibling effects on set() or batch()", () => {
  const count = signal(0);
  const seen: number[] = [];
  const reported: unknown[] = [];
  const originalReportError = globalThis.reportError;
  globalThis.reportError = (err: unknown) => reported.push(err);

  try {
    effect(() => {
      if (count() > 0) throw new Error(`boom:${count()}`);
    });
    effect(() => {
      seen.push(count());
    });

    count.set(1);
    expect(seen).toEqual([0, 1]);
    expect(reported).toHaveLength(1);
    expect((reported[0] as Error).message).toBe("boom:1");

    batch(() => {
      count.set(2);
    });
    expect(seen).toEqual([0, 1, 2]);
    expect(reported).toHaveLength(2);
    expect((reported[1] as Error).message).toBe("boom:2");
  } finally {
    globalThis.reportError = originalReportError;
  }
});

test("error reporting falls back to console.error when reportError is absent", () => {
  const count = signal(0);
  const seen: number[] = [];
  const originalReportError = globalThis.reportError;
  // @ts-expect-error simulating environment without reportError
  globalThis.reportError = undefined;
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});

  try {
    effect(() => {
      if (count() > 0) throw new Error("fallback");
    });
    effect(() => {
      seen.push(count());
    });

    count.set(1);
    expect(seen).toEqual([0, 1]);
    expect(spy).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
    globalThis.reportError = originalReportError;
  }
});
