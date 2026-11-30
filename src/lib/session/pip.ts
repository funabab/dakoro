import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";

/**
 * The Document Picture-in-Picture window (PRD 9.6, TECH-STACK 7). Chrome only
 * allows `requestWindow()` straight from a user gesture, and the gesture that
 * started sharing has usually expired by the time the picker closes, so
 * `open()` resolves `false` instead of throwing: the session view always keeps
 * its "Open Buddy window" button as the fallback.
 *
 * The window gets the app's styles and theme classes copied in, and a React
 * root renders Buddy's content. Moving or copying nodes between the two
 * documents would strand timers and state, so the root lives in the PiP
 * document and is unmounted when the window closes. The manager owns that
 * order: it forgets the window first, then unmounts the root and closes the
 * window in a microtask (see `handleClosed`). `open()` can be called again
 * after a close; it is the same manager, so content survives a reopen.
 */

export interface PipWindowRequestOptions {
  width?: number;
  height?: number;
  disallowReturnToOpener?: boolean;
  preferInitialWindowPlacement?: boolean;
}

export interface PipDocumentLike {
  readonly title: string;
  readonly documentElement: { className: string };
  readonly head: { appendChild(node: unknown): unknown };
  readonly body: { className: string; appendChild(node: unknown): unknown };
  createElement(tag: string): HTMLElement;
}

/** The parts of `Window` the manager uses; the real window fits. */
export interface PipWindowLike {
  readonly document: PipDocumentLike;
  close(): void;
  addEventListener(type: "pagehide", listener: () => void): void;
  removeEventListener(type: "pagehide", listener: () => void): void;
}

export interface DocumentPictureInPictureLike {
  requestWindow(options?: PipWindowRequestOptions): Promise<PipWindowLike>;
  readonly window: PipWindowLike | null;
}

export interface PipRootLike {
  render(children: ReactNode): void;
  unmount(): void;
}

/** The opener page, for style and theme copying. The real `Document` fits. */
export interface PipSourceDocument {
  readonly documentElement: { className: string };
  readonly body: { className: string };
  querySelectorAll(selector: string): ArrayLike<{ cloneNode(deep: boolean): unknown }>;
}

export type PipContent = (container: HTMLElement) => ReactNode;

export interface PipEnvironment {
  /** `documentPictureInPicture`, or a fake in tests. */
  pip?: DocumentPictureInPictureLike;
  /** The opener page. Defaults to `document`. */
  source?: PipSourceDocument;
  /** Creates the React root. Defaults to `react-dom/client`'s `createRoot`. */
  createRoot?: (container: HTMLElement) => PipRootLike;
  /**
   * Runs the unmount-then-close of a window that is being let go, outside
   * whatever React is doing right now. Defaults to a microtask.
   */
  defer?: (task: () => void) => void;
}

export interface PipManager {
  /** Opens the window, or returns false when Chrome refused or has no API. */
  open(content?: PipContent): Promise<boolean>;
  /** Renders new content into an open window; does nothing while closed. */
  update(content: PipContent): void;
  /**
   * Closes the window. Safe to call from anywhere, including a React effect
   * or a click inside the window itself: the root is unmounted, and the
   * window closed, just after the caller returns.
   */
  close(): void;
  isOpen(): boolean;
  /**
   * False when this browser has no Document Picture-in-Picture (Safari,
   * Firefox): the window can never open, so the screen offers no button
   * for it. Left out by test doubles, which reads as supported.
   */
  readonly supported?: boolean;
  /** Fires after the user or Chrome closed the window. */
  onClose(listener: () => void): () => void;
  dispose(): void;
}

function documentPipFrom(environment: PipEnvironment): DocumentPictureInPictureLike | undefined {
  if (environment.pip) return environment.pip;
  return (globalThis as { documentPictureInPicture?: DocumentPictureInPictureLike })
    .documentPictureInPicture;
}

function sourceDocument(environment: PipEnvironment): PipSourceDocument | undefined {
  if (environment.source) return environment.source;
  if (typeof document === "undefined") return undefined;
  return document;
}

/** Copy the theme classes and every stylesheet the app loaded. */
function copyPageShell(source: PipSourceDocument | undefined, target: PipWindowLike): void {
  if (!source) return;
  try {
    target.document.documentElement.className = source.documentElement.className;
    target.document.body.className = source.body.className;
    const nodes = source.querySelectorAll('style, link[rel="stylesheet"]');
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      if (node) target.document.head.appendChild(node.cloneNode(true));
    }
  } catch {
    // A cross-origin sheet or a document that cannot be read is not worth
    // failing the window over; Buddy still works without that stylesheet.
  }
}

export function createPipManager(environment: PipEnvironment = {}): PipManager {
  const pip = documentPipFrom(environment);
  const rootFactory = environment.createRoot ?? ((container) => createRoot(container));
  const defer = environment.defer ?? ((task) => queueMicrotask(task));
  const closeListeners = new Set<() => void>();

  let window: PipWindowLike | null = null;
  let root: PipRootLike | null = null;
  let container: HTMLElement | null = null;
  let content: ((container: HTMLElement) => ReactNode) | null = null;
  let opening: Promise<boolean> | null = null;
  let disposed = false;

  const onPageHide = (): void => {
    if (window) handleClosed(window, false);
  };

  /**
   * Lets go of a window that closed or is about to be closed.
   *
   * The manager forgets the window and its root at once, so `isOpen()` is
   * false and a late `update()` does nothing. The root itself is unmounted a
   * moment later, in a microtask, and only then is the window closed.
   * `root.unmount()` is synchronous in React and flushes every root's pending
   * work with it. Called while the tab's own root is rendering or committing
   * (a session screen effect, or a store update that lands in the same task
   * as the window's `pagehide`), it made the session screen re-render and
   * push new content into the root that was half unmounted: React's "Cannot
   * update an unmounted root", which took the page down. A microtask runs
   * after React's work on the stack has finished, never inside it.
   */
  function handleClosed(closed: PipWindowLike, closeWindow: boolean): void {
    if (window !== closed) return;
    closed.removeEventListener("pagehide", onPageHide);
    const closedRoot = root;
    window = null;
    root = null;
    container = null;
    defer(() => {
      try {
        closedRoot?.unmount();
      } catch {
        // React may already have been torn down with the window.
      }
      if (!closeWindow) return;
      try {
        closed.close();
      } catch {
        // Already gone.
      }
    });
    for (const listener of closeListeners) listener();
  }

  /**
   * The root is created as soon as the window exists, even before there is
   * content to render (the machine auto-opens the window, then the sequence
   * fills it). `update()` and a later `open(content)` need somewhere to render.
   */
  function ensureRoot(win: PipWindowLike): void {
    if (root || container) return;
    const next = win.document.createElement("div");
    next.dataset.pipRoot = "";
    win.document.body.appendChild(next);
    container = next;
    root = rootFactory(next);
  }

  /**
   * Renders into the window, and treats a root that can no longer be
   * rendered into as a closed window. Chrome can take the window (and React
   * its root) away between two renders; that must close Buddy's window, not
   * throw into the session screen and take the whole page down.
   */
  function render(win: PipWindowLike): void {
    if (!root || !container || !content) return;
    try {
      root.render(content(container));
    } catch {
      handleClosed(win, true);
    }
  }

  function renderInto(win: PipWindowLike): void {
    ensureRoot(win);
    render(win);
  }

  async function open(nextContent?: PipContent): Promise<boolean> {
    if (disposed) return false;
    if (nextContent) content = nextContent;
    if (window) {
      updateContent();
      return true;
    }
    if (!pip) return false;
    if (opening) return opening;

    opening = (async () => {
      try {
        // The approved Buddy window is a glance, 300 by 136 (owner, round
        // 5); Chrome may clamp it, so the content is fluid from 240 wide.
        // Chrome treats the size as ideal: in Chrome 158/macOS a 300×136
        // request settled at 750×468 after a frame (1176×765 with a
        // 1280×800 opener). Never check the size with `innerWidth`, which
        // reported the opener's viewport; measure `outerWidth`/`outerHeight`
        // after a frame instead. `resizeTo` needs user activation and is not
        // reliable here, so it is not used.
        const win = await pip.requestWindow({
          width: 300,
          height: 136,
          disallowReturnToOpener: true,
        });
        // `dispose()` may have run while the picker was open; a window that
        // arrives after that must not be adopted or rendered.
        if (disposed) {
          try {
            win.close();
          } catch {
            // Already gone.
          }
          return false;
        }
        window = win;
        copyPageShell(sourceDocument(environment), win);
        win.addEventListener("pagehide", onPageHide);
        renderInto(win);
        return true;
      } catch {
        // No recent user interaction, a closed picker, or no support. The
        // caller shows the "Open Buddy window" button instead.
        return false;
      } finally {
        opening = null;
      }
    })();
    return opening;
  }

  function updateContent(): void {
    if (!window) return;
    if (!root || !container) ensureRoot(window);
    render(window);
  }

  return {
    supported: pip !== undefined,
    open,
    update(nextContent) {
      content = nextContent;
      updateContent();
    },
    close() {
      if (window) handleClosed(window, true);
    },
    isOpen: () => window !== null,
    onClose(listener) {
      closeListeners.add(listener);
      return () => closeListeners.delete(listener);
    },
    dispose() {
      disposed = true;
      content = null;
      this.close();
      closeListeners.clear();
    },
  };
}
