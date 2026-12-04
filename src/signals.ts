// Values that change, and what follows them. A signal is read by calling it; an effect runs
// again when a signal it read is set. Nothing is batched: a set runs its effects before it
// returns, so what an effect writes to the page is never a step behind.

type Run = { fn: () => void; deps: Set<Set<Run>>; live: boolean };

let current: Run | null = null;
let batchDepth = 0;
const pending = new Set<Run>();

export interface ReadonlySignal<T> {
  (): T;
}

export interface Computed<T> extends ReadonlySignal<T> {
  stop(): void;
}

export interface Signal<T> extends ReadonlySignal<T> {
  set(next: T): void;
}

function report(error: unknown) {
  if (typeof globalThis.reportError === "function") globalThis.reportError(error);
  else console.error(error);
}

function runSafe(run: Run) {
  try {
    execute(run);
  } catch (error) {
    report(error);
  }
}

function flush() {
  while (pending.size > 0) {
    const queue = Array.from(pending);
    pending.clear();
    for (const run of queue) if (run.live) runSafe(run);
  }
}

/** Coalesces multiple signal writes inside `fn` so shared effects run once at the end. */
export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0) flush();
  }
}

export function signal<T>(value: T): Signal<T> {
  const readers = new Set<Run>();
  const read = (() => {
    if (current) {
      readers.add(current);
      current.deps.add(readers);
    }
    return value;
  }) as Signal<T>;
  read.set = (next: T) => {
    if (Object.is(next, value)) return;
    value = next;
    // a copy: an effect that runs again subscribes again, to the set being walked
    for (const run of Array.from(readers)) {
      if (!run.live) continue;
      if (batchDepth > 0) pending.add(run);
      else runSafe(run);
    }
  };
  return read;
}

function forget(run: Run) {
  for (const readers of run.deps) readers.delete(run);
  run.deps.clear();
}

function execute(run: Run) {
  // what it read last time may not be what it reads now (a branch not taken)
  forget(run);
  const outer = current;
  current = run;
  try {
    run.fn();
  } finally {
    current = outer;
  }
}

/** Runs `fn` now and again whenever a signal it read is set. The answer stops it. */
export function effect(fn: () => void): () => void {
  const run: Run = { fn, deps: new Set(), live: true };
  execute(run);
  return () => {
    run.live = false;
    forget(run);
  };
}

/** A value made from signals, kept up to date: read it as a signal, never set it. */
export function computed<T>(fn: () => T): Computed<T> {
  const held = signal<T>(undefined as T);
  const stop = effect(() => held.set(fn()));
  const read = (() => held()) as Computed<T>;
  read.stop = stop;
  return read;
}
