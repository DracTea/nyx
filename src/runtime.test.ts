import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import contract from "./contract.js?raw";

// The contract is on a page once, inline in <head>: evaluated here once, as a browser would.
new Function(contract)();

type Core = typeof import("./core");
type Registry = typeof import("./registry");
type Signals = typeof import("./signals");

let core: Core;
let registry: Registry;
let signals: Signals;

beforeEach(async () => {
  // a page load: the contract is there and waiting, the runtime's code has not arrived
  window.__rt!.queue.length = 0;
  window.__rt!.run = null;
  document.body.innerHTML = "";
  vi.resetModules();
  core = await import("./core");
  registry = await import("./registry");
  signals = await import("./signals");
});

const click = (selector: string) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  document.querySelector(selector)!.dispatchEvent(event);
  return event;
};

/** What a store's action or a controller's method was called with, in order. */
function recorder() {
  const calls: string[] = [];
  return {
    calls,
    note: (name: string) => (el: HTMLElement) => void calls.push(`${name}:${el.id}`),
  };
}

test("a tap before the runtime has loaded is kept and answered once, in order, when it arrives", () => {
  const { calls, note } = recorder();
  document.body.innerHTML = `<button id="a" jsaction="click:cart.open"></button><button id="b" jsaction="click:cart.close"></button>`;
  click("#a");
  click("#b");
  click("#a");
  expect(window.__rt!.queue.length).toBe(3);
  expect(calls).toEqual([]);

  registry.store("cart", { on: { open: note("open"), close: note("close") } });
  core.start({});
  expect(calls).toEqual(["open:a", "close:b", "open:a"]);
  expect(window.__rt!.queue.length).toBe(0);

  click("#b");
  expect(calls).toEqual(["open:a", "close:b", "open:a", "close:b"]);
  expect(window.__rt!.queue.length).toBe(0);
});

test("prevent holds while the tap waits: a link is not followed before its handler exists", () => {
  document.body.innerHTML = `<a id="login" href="/paskyra/" jsaction="click.prevent:ui.open"></a><a id="plain" href="/x/" jsaction="click:ui.open"></a>`;
  expect(click("#login").defaultPrevented).toBe(true);
  expect(click("#plain").defaultPrevented).toBe(false);
  const form = `<form id="f" jsaction="submit.prevent:ui.signIn"><button></button></form>`;
  document.body.innerHTML = form;
  const submit = new Event("submit", { bubbles: true, cancelable: true });
  document.querySelector("#f")!.dispatchEvent(submit);
  expect(submit.defaultPrevented).toBe(true);
});

test("the nearest element naming the event handles it, and an event nobody names costs nothing", () => {
  const { calls, note } = recorder();
  registry.store("ui", {
    on: { outer: note("outer"), inner: note("inner"), typed: note("typed") },
  });
  core.start({});
  document.body.innerHTML = `
    <div id="o" jsaction="click:ui.outer">
      <button id="i" jsaction="input:ui.typed; click:ui.inner"><span id="deep"></span></button>
      <p id="plain"></p>
    </div><p id="outside"></p>`;
  click("#deep");
  click("#plain");
  click("#outside");
  expect(calls).toEqual(["inner:i", "outer:o"]);
  expect(window.__rt!.queue.length).toBe(0);
});

test("an action with no event named is a click's, as in Wiz", () => {
  const { calls, note } = recorder();
  registry.store("cart", { on: { open: note("open"), typed: note("typed") } });
  core.start({});
  document.body.innerHTML = `<button id="plain" jsaction="cart.open"></button><input id="both" jsaction=" input : cart.typed ;cart.open; ">`;
  click("#plain");
  click("#both");
  document.querySelector("#both")!.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector("#plain")!.dispatchEvent(new Event("input", { bubbles: true }));
  expect(calls).toEqual(["open:plain", "open:both", "typed:both"]);
});

test("a key is named, and other keys pass", () => {
  const { calls, note } = recorder();
  registry.store("ui", { on: { shut: note("shut") } });
  core.start({});
  document.body.innerHTML = `<input id="k" jsaction="keydown.escape:ui.shut">`;
  const press = (key: string) =>
    document
      .querySelector("#k")!
      .dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  press("a");
  press("Enter");
  expect(calls).toEqual([]);
  press("Escape");
  expect(calls).toEqual(["shut:k"]);
});

test("a controller's code is fetched at its first event, once, and its method gets the element", async () => {
  const seen: string[] = [];
  let fetched = 0;
  class Disclosure extends core.Controller {
    connect() {
      seen.push(`connect:${this.root.id}`);
    }
    toggle(el: HTMLElement, event: Event) {
      seen.push(`toggle:${this.root.id}:${el.id}:${event.type}:${this.ref("panel")?.id}`);
    }
    disconnect() {
      seen.push(`disconnect:${this.root.id}`);
    }
  }
  const loaders = {
    "./components/sections/disclosure.ts": () => (
      fetched++,
      Promise.resolve({ default: Disclosure })
    ),
    // the same name further down the folders' order is never the one taken
    "./components/base/disclosure.ts": () => Promise.reject(new Error("the wrong folder")),
    "./components/base/old.ts": () =>
      Promise.resolve({ default: () => ({ an: "Alpine component" }) }),
  };
  document.body.innerHTML = `
    <li id="one" jscontroller="disclosure"><button id="b1" jsaction="click:toggle"></button><ul id="p1" jsname="panel"></ul></li>
    <li id="two" jscontroller="disclosure"><button id="b2" jsaction="click:toggle"></button></li>
    <div id="alpine" jscontroller="old"><button id="b3" jsaction="click:toggle"></button></div>
    <div id="gone" jscontroller="nope"><button id="b4" jsaction="click:toggle"></button></div>
    <button id="loose" jsaction="click:toggle"></button>`;
  click("#b1");
  core.start(loaders, { folders: ["sections", "base", "singleton"] });
  expect(fetched).toBe(1);
  await vi.waitFor(() => expect(seen).toEqual(["connect:one", "toggle:one:b1:click:p1"]));

  click("#b1");
  click("#b2");
  await vi.waitFor(() => expect(seen.length).toBe(5));
  expect(seen.slice(2)).toEqual([
    "toggle:one:b1:click:p1",
    "connect:two",
    "toggle:two:b2:click:undefined",
  ]);
  expect(fetched).toBe(2);

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  click("#b3");
  click("#b4");
  click("#loose");
  await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(3));
  expect(warn.mock.calls.map((call) => call[0])).toEqual([
    "nyx: no controller is named nope",
    "nyx: toggle is named outside any controller",
    "nyx: old is not a controller",
  ]);
  warn.mockRestore();

  // a page swapped: what left is told, and nothing of it is kept
  document.querySelector("#one")!.remove();
  core.scan();
  await vi.waitFor(() => expect(seen[seen.length - 1]).toBe("disconnect:one"));
});

test("a controller that says eager is fetched at the scan, without an event", async () => {
  let fetched = 0;
  class Header extends core.Controller {}
  document.body.innerHTML = `<header jscontroller="header" data-load="eager"></header><div jscontroller="header"></div>`;
  core.start({
    "./components/singleton/header.ts": () => (fetched++, Promise.resolve({ default: Header })),
  });
  expect(fetched).toBe(1);
  core.scan();
  expect(fetched).toBe(1);
});

test("a binding follows its value, and a view's one operator is not", () => {
  const count = signals.signal(0);
  const open = signals.signal(false);
  const share = signals.signal("40%");
  const link = signals.signal<string | null>("/krepselis/");
  registry.store("cart", {
    count,
    any: signals.computed(() => count() > 0),
    open,
    share,
    link,
    // one that takes the element answers for that element
    has: (el: HTMLElement) => el.dataset.slug === "puodelis" && count() > 0,
  });
  document.body.innerHTML = `
    <sup id="n" data-text="cart.count" data-show="cart.any" hidden></sup>
    <p id="empty" data-show="!cart.any"></p>
    <aside id="box" data-class="is-open:cart.open is-full:cart.any"></aside>
    <a id="a" data-attr="href:cart.link"></a>
    <span id="bar" data-style="width:cart.share"></span>
    <button id="w1" data-slug="puodelis" data-class="is-on:cart.has"></button>
    <button id="w2" data-slug="kepure" data-class="is-on:cart.has"></button>`;
  core.start({});
  const el = (id: string) => document.querySelector<HTMLElement>(id)!;
  expect([el("#n").textContent, el("#n").hidden, el("#empty").hidden]).toEqual(["0", true, false]);
  expect([el("#box").className, el("#a").getAttribute("href"), el("#bar").style.width]).toEqual([
    "",
    "/krepselis/",
    "40%",
  ]);

  count.set(2);
  open.set(true);
  share.set("100%");
  link.set(null);
  expect([el("#n").textContent, el("#n").hidden, el("#empty").hidden]).toEqual(["2", false, true]);
  expect([
    [...el("#box").classList].sort(),
    el("#a").hasAttribute("href"),
    el("#bar").style.width,
  ]).toEqual([["is-full", "is-open"], false, "100%"]);
  expect([el("#w1").className, el("#w2").className]).toEqual(["is-on", ""]);

  // what left the page is let go at the next scan: its value changing touches nothing
  const gone = el("#n");
  gone.remove();
  core.scan();
  count.set(9);
  expect(gone.textContent).toBe("2");
});

test("a page scanned again binds nothing a second time", () => {
  const count = signals.signal(1);
  let reads = 0;
  // a value a view names is read once per binding and once more each time it changes
  registry.store("cart", { count: () => (reads++, count()) });
  document.body.innerHTML = `<main><sup id="n" data-text="cart.count"></sup></main>`;
  core.start({});
  expect(reads).toBe(1);
  core.scan();
  core.scan(document.querySelector("main")!);
  expect(reads).toBe(1);
  count.set(2);
  expect([reads, document.querySelector("#n")!.textContent]).toEqual([2, "2"]);

  // what a swapped page brings is bound; what was there is left as it is
  document
    .querySelector("main")!
    .insertAdjacentHTML("beforeend", `<b id="new" data-text="cart.count"></b>`);
  core.scan();
  expect([reads, document.querySelector("#new")!.textContent]).toEqual([3, "2"]);
});

test("a name that is nothing is said once, and reads as nothing", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  registry.store("cart", { count: signals.signal(1) });
  document.body.innerHTML = `<i id="a" data-text="cart.cuont"></i><i id="b" data-text="cart.cuont"></i><i id="c" data-show="basket.any"></i>`;
  core.start({});
  expect(warn.mock.calls.map((call) => call[0])).toEqual([
    "nyx: nothing is named cart.cuont",
    "nyx: nothing is named basket.any",
  ]);
  expect(document.querySelector<HTMLElement>("#a")!.textContent).toBe("");
  expect(document.querySelector<HTMLElement>("#c")!.hidden).toBe(true);
  click("#a");
  warn.mockRestore();
});

test("a list keeps a row by its key: a changed line is the same element with a new number in it", () => {
  type Line = { key: string; title: string; qty: number; url: string };
  const lines = signals.signal<Line[]>([
    { key: "a", title: "Puodelis", qty: 1, url: "/a/" },
    { key: "b", title: "Kepurė", qty: 2, url: "/b/" },
  ]);
  const { calls, note } = recorder();
  registry.store("cart", {
    lines,
    count: signals.computed(() => lines().length),
    on: { less: note("less") },
  });
  document.body.innerHTML = `
    <ul id="list"><template data-each="cart.lines" data-key="key">
      <li><a data-attr="href:url" data-text="title"></a><b data-text="qty"></b><i data-text="cart.count"></i><button id="less" jsaction="click:cart.less"></button></li>
    </template></ul>`;
  core.start({});
  const rows = () => [...document.querySelectorAll<HTMLElement>("#list > li")];
  const shown = () =>
    rows().map(
      (li) =>
        `${li.dataset.key}:${li.querySelector("a")!.getAttribute("href")}:${li.querySelector("a")!.textContent}:${li.querySelector("b")!.textContent}:${li.querySelector("i")!.textContent}`,
    );
  expect(shown()).toEqual(["a:/a/:Puodelis:1:2", "b:/b/:Kepurė:2:2"]);
  const [first, second] = rows();

  // a quantity changed, a line added in front
  lines.set([
    { key: "c", title: "Džemperis", qty: 1, url: "/c/" },
    { key: "a", title: "Puodelis", qty: 5, url: "/a/" },
    { key: "b", title: "Kepurė", qty: 2, url: "/b/" },
  ]);
  expect(shown()).toEqual(["c:/c/:Džemperis:1:3", "a:/a/:Puodelis:5:3", "b:/b/:Kepurė:2:3"]);
  expect([rows()[1], rows()[2]]).toEqual([first, second]);

  // reordered and one gone: the ones that stayed are still themselves
  lines.set([
    { key: "b", title: "Kepurė", qty: 2, url: "/b/" },
    { key: "c", title: "Džemperis", qty: 1, url: "/c/" },
  ]);
  expect(shown()).toEqual(["b:/b/:Kepurė:2:2", "c:/c/:Džemperis:1:2"]);
  expect(rows()[0]).toBe(second);
  expect(first.isConnected).toBe(false);

  // a row's button is an element like any other: its action finds the row's key
  rows()[1]
    .querySelector("button")!
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(calls).toEqual(["less:less"]);
  expect(rows()[1].querySelector("button")!.closest<HTMLElement>("[data-key]")!.dataset.key).toBe(
    "c",
  );

  lines.set([]);
  expect(rows()).toEqual([]);
});

test("start() resolves controllers by filename by default and supports custom resolve", async () => {
  const seen: string[] = [];
  class Modal extends core.Controller {
    open() {
      seen.push("modal:open");
    }
  }
  class Tabs extends core.Controller {
    pick() {
      seen.push("tabs:pick");
    }
  }

  document.body.innerHTML = `
    <div jscontroller="modal"><button id="m" jsaction="open"></button></div>
    <div jscontroller="tabs"><button id="t" jsaction="pick"></button></div>`;
  core.start({
    "./widgets/modal.js": () => Promise.resolve({ default: Modal }),
    tabs: () => Promise.resolve({ default: Tabs }),
  });
  click("#m");
  click("#t");
  await vi.waitFor(() => expect(seen).toEqual(["modal:open", "tabs:pick"]));

  // custom resolve can map nested paths to custom names and skip others
  seen.length = 0;
  document.body.innerHTML = `<div jscontroller="ui/modal"><button id="m2" jsaction="open"></button></div>`;
  core.start(
    {
      "./src/ui/modal.ts": () => Promise.resolve({ default: Modal }),
      "./src/ignored.ts": () => Promise.reject(new Error("should be skipped")),
    },
    {
      resolve: (path) => (path.includes("/ui/") ? path.replace(/.*\/src\/|\.ts$/g, "") : null),
    },
  );
  click("#m2");
  await vi.waitFor(() => expect(seen).toEqual(["modal:open"]));
});

test("a controller that fails to load can be retried on the next interaction", async () => {
  let attempts = 0;
  const seen: string[] = [];
  class Retryable extends core.Controller {
    ping() {
      seen.push("pong");
    }
  }
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  document.body.innerHTML = `<div jscontroller="retry"><button id="go" jsaction="ping"></button></div>`;
  core.start({
    retry: () => {
      attempts++;
      if (attempts === 1) return Promise.reject(new Error("offline"));
      return Promise.resolve({ default: Retryable });
    },
  });

  click("#go");
  await vi.waitFor(() => expect(err).toHaveBeenCalledTimes(1));
  expect(seen).toEqual([]);

  click("#go");
  await vi.waitFor(() => expect(seen).toEqual(["pong"]));
  expect(attempts).toBe(2);
  err.mockRestore();
});

test("data-load=visible cleans up its observer when removed and does not duplicate on rescan", () => {
  let observed = 0;
  let disconnected = 0;
  const OriginalIO = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = class {
    observe() {
      observed++;
    }
    disconnect() {
      disconnected++;
    }
    unobserve() {}
    takeRecords() {
      return [];
    }
    root = null;
    rootMargin = "";
    thresholds = [];
  } as unknown as typeof IntersectionObserver;

  try {
    document.body.innerHTML = `<section id="map" jscontroller="map" data-load="visible"></section>`;
    core.start({ map: () => Promise.resolve({ default: core.Controller }) });
    core.scan();
    expect(observed).toBe(1);
    expect(disconnected).toBe(0);

    document.querySelector("#map")!.remove();
    core.scan();
    expect(disconnected).toBe(1);
  } finally {
    globalThis.IntersectionObserver = OriginalIO;
  }
});

test("multiline bindings, textarea/select value sync, and style removal work", () => {
  const open = signals.signal(true);
  const text = signals.signal("hello");
  const color = signals.signal<string | null>("red");
  registry.store("form", { open, text, color });
  document.body.innerHTML = `
    <div id="box" data-class="
      is-open:form.open
      is-closed:!form.open
    " data-style="color:form.color"></div>
    <textarea id="ta" data-attr="value:form.text"></textarea>
    <select id="sel" data-attr="value:form.text">
      <option value="hello">Hello</option>
      <option value="world">World</option>
    </select>`;
  core.start({});

  const box = document.querySelector<HTMLElement>("#box")!;
  const ta = document.querySelector<HTMLTextAreaElement>("#ta")!;
  const sel = document.querySelector<HTMLSelectElement>("#sel")!;
  expect(box.classList.contains("is-open")).toBe(true);
  expect(box.classList.contains("is-closed")).toBe(false);
  expect(box.style.color).toBe("red");
  expect(ta.value).toBe("hello");
  expect(sel.value).toBe("hello");

  text.set("world");
  color.set(null);
  expect(ta.value).toBe("world");
  expect(sel.value).toBe("world");
  expect(box.style.color).toBe("");
});

test("ref() and refs() scope to their own controller, cleanup() runs on disconnect, and disconnected roots skip connect", async () => {
  const seen: string[] = [];
  class Outer extends core.Controller {
    connect() {
      seen.push(`ref:${this.ref("item")?.id}`);
      seen.push(
        `refs:${this.refs("item")
          .map((el) => el.id)
          .join(",")}`,
      );
      this.cleanup(() => seen.push("cleanup:outer"));
    }
    disconnect() {
      seen.push("disconnect:outer");
    }
  }
  class Slow extends core.Controller {
    connect() {
      seen.push("connect:slow");
    }
  }

  let resolveSlow!: (mod: Record<string, unknown>) => void;
  document.body.innerHTML = `
    <div id="outer" jscontroller="outer" data-load="eager">
      <div id="inner" jscontroller="inner">
        <span id="nested" jsname="item"></span>
      </div>
      <span id="a" jsname="item"></span>
      <span id="b" jsname="item"></span>
    </div>
    <div id="slow" jscontroller="slow"><button id="go" jsaction="noop"></button></div>`;

  core.start({
    outer: () => Promise.resolve({ default: Outer }),
    slow: () =>
      new Promise((resolve) => {
        resolveSlow = resolve;
      }),
  });

  await vi.waitFor(() => expect(seen).toEqual(["ref:a", "refs:a,b"]));

  // Trigger slow load, then remove it from DOM before module arrives
  click("#go");
  document.querySelector("#slow")!.remove();
  resolveSlow({ default: Slow });
  await Promise.resolve();

  // Remove outer and scan -> cleanup runs before disconnect
  document.querySelector("#outer")!.remove();
  core.scan();
  await vi.waitFor(() =>
    expect(seen).toEqual(["ref:a", "refs:a,b", "cleanup:outer", "disconnect:outer"]),
  );
});

test("keydown.space triggers actions and text node targets resolve to parent element", () => {
  const { calls, note } = recorder();
  registry.store("ui", { on: { toggle: note("toggle") } });
  core.start({});
  document.body.innerHTML = `<div id="btn" jsaction="keydown.space.prevent:ui.toggle; click:ui.toggle">Click me</div>`;
  const btn = document.querySelector("#btn")!;

  const space = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
  btn.dispatchEvent(space);
  expect(space.defaultPrevented).toBe(true);

  const textClick = new MouseEvent("click", { bubbles: true, cancelable: true });
  btn.firstChild!.dispatchEvent(textClick);
  expect(calls).toEqual(["toggle:btn", "toggle:btn"]);
});

test("scan(el) connects el itself when it is an early controller and each(template) starts template itself", async () => {
  let connects = 0;
  class Box extends core.Controller {
    connect() {
      connects++;
    }
  }
  registry.store("list", { items: signals.signal([{ key: "a", label: "Alpha" }]) });
  core.start({ box: () => Promise.resolve({ default: Box }) });

  const section = document.createElement("section");
  section.setAttribute("jscontroller", "box");
  section.setAttribute("data-load", "eager");
  document.body.append(section);

  core.scan(section);
  await vi.waitFor(() => expect(connects).toBe(1));
  core.scan(section);
  await Promise.resolve();
  expect(connects).toBe(1);

  const wrap = document.createElement("div");
  wrap.innerHTML = `<template data-each="list.items"><span data-text="label"></span></template>`;
  document.body.append(wrap);
  const tpl = wrap.querySelector("template")!;
  core.scan(tpl);
  expect(wrap.querySelectorAll("span").length).toBe(1);
  expect(wrap.querySelector("span")!.textContent).toBe("Alpha");
});

test("a controller whose connect() throws is constructed once, logged as connect failure, and not retried", async () => {
  let constructed = 0;
  let pings = 0;
  class Broken extends core.Controller {
    constructor(root: HTMLElement) {
      super(root);
      constructed++;
    }
    connect() {
      throw new Error("bad connect");
    }
    ping() {
      pings++;
    }
  }
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    document.body.innerHTML = `<div id="b" jscontroller="broken" data-load="eager"><button id="btn" jsaction="ping"></button></div>`;
    core.start({ broken: () => Promise.resolve({ default: Broken }) });

    await vi.waitFor(() => expect(constructed).toBe(1));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toContain("failed to connect");
    expect(String(spy.mock.calls[0][0])).not.toContain("could not be loaded");

    click("#btn");
    click("#btn");
    core.scan();
    core.scan();
    await vi.waitFor(() => expect(pings).toBe(2));
    expect(constructed).toBe(1);
  } finally {
    spy.mockRestore();
  }
});

test("data-class and data-attr split pairs on the last colon", () => {
  const open = signals.signal(false);
  registry.store("ui", { open });
  document.body.innerHTML = `<div id="nav" data-class="on:menu:ui.open" data-attr="aria-expanded:ui.open"></div>`;
  core.start({});

  const nav = document.querySelector("#nav")!;
  expect(nav.classList.contains("on:menu")).toBe(false);
  expect(nav.hasAttribute("aria-expanded")).toBe(false);

  open.set(true);
  expect(nav.classList.contains("on:menu")).toBe(true);
  expect(nav.getAttribute("aria-expanded")).toBe("");
});

test("Controller.signal aborts listeners on teardown and is already aborted inside disconnect()", async () => {
  let hits = 0;
  let abortedInDisconnect = false;
  let lazyAbortedInDisconnect = false;

  class Watcher extends core.Controller {
    connect() {
      window.addEventListener("nyx-ping", () => hits++, { signal: this.signal });
    }
    disconnect() {
      abortedInDisconnect = this.signal.aborted;
    }
  }
  class LazySignal extends core.Controller {
    disconnect() {
      lazyAbortedInDisconnect = this.signal.aborted;
    }
  }

  document.body.innerHTML = `
    <div id="w" jscontroller="watcher" data-load="eager"></div>
    <div id="l" jscontroller="lazy" data-load="eager"></div>`;
  core.start({
    watcher: () => Promise.resolve({ default: Watcher }),
    lazy: () => Promise.resolve({ default: LazySignal }),
  });

  await vi.waitFor(() => {
    window.dispatchEvent(new Event("nyx-ping"));
    expect(hits).toBeGreaterThan(0);
  });
  const beforeTeardown = hits;

  document.querySelector("#w")!.remove();
  document.querySelector("#l")!.remove();
  core.scan();
  await vi.waitFor(() => expect(abortedInDisconnect).toBe(true));
  expect(lazyAbortedInDisconnect).toBe(true);

  window.dispatchEvent(new Event("nyx-ping"));
  expect(hits).toBe(beforeTeardown);
});

test("dist/contract.sha256 matches the sha256 of src/contract.js when dist exists", () => {
  const hashPath = resolve("dist/contract.sha256");
  if (!existsSync(hashPath)) return;
  const expected = `sha256-${createHash("sha256")
    .update(readFileSync(resolve("src/contract.js")))
    .digest("base64")}`;
  expect(readFileSync(hashPath, "utf8").trim()).toBe(expected);
});
