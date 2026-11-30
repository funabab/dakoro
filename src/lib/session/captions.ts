/**
 * Buddy's words as captions (PRD 9.9). The reply streams in chunks; with
 * "Buddy speaks aloud" on each chunk is held until its audio starts, so the
 * caption never runs ahead of the voice. With speech off the text appears as
 * it streams. The view reads a snapshot through `useSyncExternalStore`.
 *
 * Only one reply is captioned at a time. `begin()` starts a reply, `clear()`
 * ends it (End, Skip, unmount) and also drops anything still waiting.
 */

export interface CaptionSnapshot {
  /** The words the voice has started, or all words with speech off. */
  readonly text: string;
  /** True while a reply is streaming or its audio is still queued. */
  readonly live: boolean;
}

export interface ReplyCaptions {
  subscribe(listener: () => void): () => void;
  getSnapshot(): CaptionSnapshot;
}

export interface CaptionStore extends ReplyCaptions {
  /** Starts a reply. `spoken` is the setting for this reply, read once. */
  begin(spoken: boolean): void;
  /** A chunk arrived; held for the voice when speaking, shown when not. */
  generated(chunk: string): void;
  /** The voice started this line; reveal it and anything before it. */
  playing(line: string): void;
  /** A line ended without starting (or at all); reveal what was held. */
  settled(line: string): void;
  /** No more text is coming. */
  finish(): void;
  clear(): void;
}

const EMPTY: CaptionSnapshot = { text: "", live: false };

export function createCaptionStore(): CaptionStore {
  const listeners = new Set<() => void>();
  let snapshot: CaptionSnapshot = EMPTY;
  let held: string[] = [];
  let spoken = true;
  let active = false;
  let generating = false;

  function publish(next: CaptionSnapshot): void {
    if (next.text === snapshot.text && next.live === snapshot.live) return;
    snapshot = next;
    for (const listener of listeners) listener();
  }

  function shownText(): string {
    return snapshot.text;
  }

  function reveal(count: number): void {
    if (count <= 0) return;
    const words = held.slice(0, count);
    held = held.slice(count);
    const text = [shownText(), ...words].filter((part) => part.length > 0).join(" ");
    publish({ text, live: active && (generating || held.length > 0) });
  }

  function settleIfDone(): void {
    if (active && !generating && held.length === 0) {
      publish({ text: snapshot.text, live: false });
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      return snapshot;
    },
    begin(spokenSetting) {
      active = true;
      spoken = spokenSetting;
      generating = true;
      held = [];
      publish({ text: "", live: true });
    },
    generated(chunk) {
      if (!active || chunk.length === 0) return;
      if (spoken) {
        held.push(chunk);
        publish({ text: snapshot.text, live: true });
      } else {
        const text = [shownText(), chunk].filter((part) => part.length > 0).join(" ");
        publish({ text, live: true });
      }
    },
    playing(line) {
      if (!active || !spoken) return;
      const index = held.indexOf(line);
      if (index === -1) {
        // A nudge, a question or a repeated line: not part of this reply.
        settleIfDone();
        return;
      }
      reveal(index + 1);
    },
    settled(line) {
      if (!active || !spoken) return;
      const index = held.indexOf(line);
      if (index === -1) return;
      // The voice never started this chunk (synthesis failed): show it now
      // rather than leave the caption stuck behind audio that will not come.
      reveal(index + 1);
    },
    finish() {
      if (!active) return;
      generating = false;
      if (!spoken) {
        publish({ text: snapshot.text, live: false });
        return;
      }
      settleIfDone();
    },
    clear() {
      active = false;
      generating = false;
      spoken = true;
      held = [];
      publish(EMPTY);
    },
  };
}
