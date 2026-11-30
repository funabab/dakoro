import { describe, expect, it, vi } from "vitest";
import {
  createPipManager,
  type PipDocumentLike,
  type PipRootLike,
  type PipSourceDocument,
  type PipWindowLike,
} from "./pip";

function fakeDocument(): PipDocumentLike & { readonly appended: unknown[] } {
  const appended: unknown[] = [];
  return {
    appended,
    title: "",
    documentElement: { className: "" },
    head: {
      appendChild(node) {
        appended.push(node);
      },
    },
    body: {
      className: "",
      appendChild(node) {
        appended.push(node);
      },
    },
    createElement() {
      return { dataset: {} } as unknown as HTMLElement;
    },
  };
}

interface FakePipWindow extends PipWindowLike {
  readonly document: PipDocumentLike & { readonly appended: unknown[] };
  closed: boolean;
  emitPageHide(): void;
}

function fakeWindow(): FakePipWindow {
  let onHide: (() => void) | null = null;
  const document = fakeDocument();
  const win: FakePipWindow = {
    document,
    closed: false,
    close() {
      win.closed = true;
      onHide?.();
    },
    addEventListener(type, listener) {
      if (type === "pagehide") onHide = listener;
    },
    removeEventListener() {
      onHide = null;
    },
    emitPageHide() {
      onHide?.();
    },
  };
  return win;
}

function fakeSource(): PipSourceDocument {
  const nodes = [{ cloneNode: () => "style" }, { cloneNode: () => "link" }];
  return {
    documentElement: { className: "dark" },
    body: { className: "session-body" },
    querySelectorAll: () => nodes,
  };
}

function fakeRoot(): PipRootLike & { readonly renders: unknown[]; unmounted: number } {
  const renders: unknown[] = [];
  const root = {
    renders,
    unmounted: 0,
    render(children: unknown) {
      renders.push(children);
    },
    unmount() {
      root.unmounted += 1;
    },
  };
  return root;
}

describe("the PiP window manager", () => {
  it("opens once, copies styles and theme classes, and renders a root", async () => {
    const requests: unknown[] = [];
    const win = fakeWindow();
    const root = fakeRoot();
    const manager = createPipManager({
      pip: {
        window: null,
        async requestWindow(options) {
          requests.push(options);
          return win;
        },
      },
      source: fakeSource(),
      createRoot: () => root,
    });

    await expect(manager.open(() => "Buddy")).resolves.toBe(true);
    expect(manager.isOpen()).toBe(true);
    expect(requests).toEqual([{ width: 300, height: 136, disallowReturnToOpener: true }]);
    expect(root.renders).toEqual(["Buddy"]);
    expect(win.document.documentElement.className).toBe("dark");
    expect(win.document.body.className).toBe("session-body");
    expect(win.document.appended).toEqual(["style", "link", expect.anything()]);

    // Opening again reuses the window instead of evicting it.
    await expect(manager.open(() => "Still Buddy")).resolves.toBe(true);
    expect(requests).toHaveLength(1);
    expect(root.renders.at(-1)).toBe("Still Buddy");
  });

  it("renders into a window that was opened before there was content", async () => {
    const win = fakeWindow();
    const root = fakeRoot();
    const manager = createPipManager({
      pip: { window: null, requestWindow: async () => win },
      source: fakeSource(),
      createRoot: () => root,
    });

    // The machine opens the window as soon as the session claims its slot;
    // the sequence arrives later.
    await expect(manager.open()).resolves.toBe(true);
    expect(root.renders).toHaveLength(0);

    manager.update(() => "Buddy");
    expect(root.renders).toEqual(["Buddy"]);

    await expect(manager.open(() => "Still Buddy")).resolves.toBe(true);
    expect(root.renders.at(-1)).toBe("Still Buddy");
  });

  it("detects the window closing and can reopen it", async () => {
    const win = fakeWindow();
    const roots: Array<PipRootLike & { unmounted: number }> = [];
    const onClose = vi.fn();
    const manager = createPipManager({
      pip: { window: null, requestWindow: async () => win },
      source: fakeSource(),
      createRoot: () => {
        const root = fakeRoot();
        roots.push(root);
        return root;
      },
    });
    const unsubscribe = manager.onClose(onClose);

    await manager.open(() => "Buddy");
    win.emitPageHide();

    expect(manager.isOpen()).toBe(false);
    await Promise.resolve();
    expect(roots[0]?.unmounted).toBe(1);
    // The user closed it; the manager has nothing left to close.
    expect(win.closed).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);

    await expect(manager.open()).resolves.toBe(true);
    expect(manager.isOpen()).toBe(true);
    expect(roots).toHaveLength(2);

    unsubscribe();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("fails quietly without the API or without user activation", async () => {
    const missing = createPipManager({ source: fakeSource(), createRoot: () => fakeRoot() });
    await expect(missing.open(() => "Buddy")).resolves.toBe(false);
    expect(missing.isOpen()).toBe(false);

    const rejected = createPipManager({
      pip: {
        window: null,
        requestWindow: async () => {
          throw new DOMException("No activation", "NotAllowedError");
        },
      },
      source: fakeSource(),
      createRoot: () => fakeRoot(),
    });
    await expect(rejected.open(() => "Buddy")).resolves.toBe(false);
  });

  it("does not adopt a window that arrives after dispose", async () => {
    const win = fakeWindow();
    let resolveWindow!: (value: PipWindowLike) => void;
    const root = fakeRoot();
    const manager = createPipManager({
      pip: {
        window: null,
        requestWindow: () =>
          new Promise<PipWindowLike>((resolve) => {
            resolveWindow = resolve;
          }),
      },
      source: fakeSource(),
      createRoot: () => root,
    });

    const opening = manager.open(() => "Buddy");
    manager.dispose();
    resolveWindow(win);

    await expect(opening).resolves.toBe(false);
    expect(manager.isOpen()).toBe(false);
    expect(root.unmounted).toBe(0);
    expect(win.closed).toBe(true);
    expect(win.document.appended).toHaveLength(0);
  });

  it("closes, unmounts and stops notifying after dispose", async () => {
    const win = fakeWindow();
    const root = fakeRoot();
    const onClose = vi.fn();
    const manager = createPipManager({
      pip: { window: null, requestWindow: async () => win },
      source: fakeSource(),
      createRoot: () => root,
    });
    manager.onClose(onClose);
    await manager.open(() => "Buddy");

    manager.dispose();
    expect(manager.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(root.unmounted).toBe(1);
    expect(win.closed).toBe(true);

    manager.dispose();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes the window, and never throws, when its root can no longer be rendered", async () => {
    const win = fakeWindow();
    const root = fakeRoot();
    let gone = false;
    const manager = createPipManager({
      pip: { window: null, requestWindow: async () => win },
      source: fakeSource(),
      createRoot: () => ({
        ...root,
        render: (children) => {
          // What React throws once the window took its root away.
          if (gone) throw new Error("Cannot update an unmounted root.");
          root.render(children);
        },
      }),
    });
    const closed = vi.fn();
    manager.onClose(closed);
    expect(await manager.open(() => "first")).toBe(true);

    gone = true;
    expect(() => manager.update(() => "second")).not.toThrow();
    expect(manager.isOpen()).toBe(false);
    expect(closed).toHaveBeenCalledTimes(1);
    // And it can be opened again afterwards.
    gone = false;
    expect(await manager.open(() => "third")).toBe(true);
  });

  it("forgets the window at once, then unmounts the root, then closes the window", async () => {
    const order: string[] = [];
    const win = fakeWindow();
    const closeWindow = win.close.bind(win);
    win.close = () => {
      order.push("close");
      closeWindow();
    };
    const root = fakeRoot();
    const manager = createPipManager({
      pip: { window: null, requestWindow: async () => win },
      source: fakeSource(),
      createRoot: () => ({
        render: (children) => root.render(children),
        unmount: () => {
          order.push("unmount");
          root.unmount();
        },
      }),
    });
    const closed = vi.fn();
    manager.onClose(closed);
    await manager.open(() => "Buddy");

    manager.close();
    // Nothing has touched React or the window yet: the caller may be in the
    // middle of a render, a commit or a click inside the window.
    expect(order).toEqual([]);
    expect(manager.isOpen()).toBe(false);
    expect(closed).toHaveBeenCalledTimes(1);
    // New content in that gap goes nowhere.
    manager.update(() => "late");
    expect(root.renders).toEqual(["Buddy"]);

    await Promise.resolve();
    expect(order).toEqual(["unmount", "close"]);
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
