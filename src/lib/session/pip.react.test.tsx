import { act, cleanup, render } from "@testing-library/react";
import { useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { createPipManager, type PipManager, type PipWindowLike } from "./pip";

/**
 * The manager against real React, the way the session screen uses it: the
 * tab's root re-renders from a store and pushes new content into the
 * window's root after every commit.
 */

afterEach(cleanup);

function createStore() {
  let value = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: number) {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

type Store = ReturnType<typeof createStore>;

function Screen({ pip, store }: { pip: PipManager; store: Store }) {
  const value = useSyncExternalStore(store.subscribe, store.get);
  // No dependency list, as in the session screen: every commit of the tab
  // refreshes the window.
  useEffect(() => {
    pip.update(() => <p>Buddy {value}</p>);
  });
  return <p>Tab {value}</p>;
}

/** Closes the window from an effect, as round 1's fix did. */
function Closer({ pip, store }: { pip: PipManager; store: Store }) {
  const value = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => {
    if (value === 1) pip.close();
  }, [value, pip]);
  return null;
}

function setUp() {
  let hide: (() => void) | null = null;
  const closes: number[] = [];
  const win: PipWindowLike = {
    document,
    close: () => closes.push(1),
    addEventListener: (_type, listener) => {
      hide = listener;
    },
    removeEventListener: () => {
      hide = null;
    },
  };
  const rendersOnDeadRoot: string[] = [];
  const manager = createPipManager({
    pip: { window: null, requestWindow: async () => win },
    createRoot: (container) => {
      const root = createRoot(container);
      let unmounted = false;
      return {
        render(children) {
          if (unmounted) rendersOnDeadRoot.push("render after unmount");
          root.render(children);
        },
        unmount() {
          unmounted = true;
          root.unmount();
        },
      };
    },
  });
  const store = createStore();
  return {
    manager,
    store,
    closes,
    rendersOnDeadRoot,
    emitPageHide: () => hide?.(),
  };
}

describe("the PiP window manager with real React roots", () => {
  it("never renders into the window's root while that root is unmounting", async () => {
    const { manager, store, rendersOnDeadRoot, emitPageHide } = setUp();
    render(<Screen pip={manager} store={store} />);
    await act(async () => {
      await manager.open();
    });
    expect(document.body.textContent).toContain("Buddy 0");

    // A store update and the window's `pagehide` land in the same task: the
    // tab has a synchronous re-render pending when the window goes. React's
    // `root.unmount()` flushes that re-render, whose effect then refreshes
    // the window. This is what threw "Cannot update an unmounted root".
    await act(async () => {
      store.set(1);
      emitPageHide();
    });

    expect(rendersOnDeadRoot).toEqual([]);
    expect(manager.isOpen()).toBe(false);
    expect(document.body.textContent).toContain("Tab 1");
    expect(document.body.textContent).not.toContain("Buddy");
  });

  it("closes from inside the tab's own effect without touching React mid-commit", async () => {
    const { manager, store, closes, rendersOnDeadRoot } = setUp();
    render(
      <>
        <Screen pip={manager} store={store} />
        <Closer pip={manager} store={store} />
      </>,
    );
    await act(async () => {
      await manager.open();
    });

    await act(async () => {
      store.set(1);
    });

    expect(rendersOnDeadRoot).toEqual([]);
    expect(closes).toHaveLength(1);
    expect(document.body.textContent).not.toContain("Buddy");
  });
});
