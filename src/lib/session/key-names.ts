import { z } from "zod";
import type { NanoClient } from "./nano";
import { buildKeyNamesPrompt, parseModelJson } from "./prompts";

/**
 * The "Watching for" line (PRD 9.4). Nano prepares a few short names from the
 * goal; the answer is validated and normalised before the screen can show it.
 * Preparation waits for a pause in typing, and a newer goal cancels the older
 * work, so a queue of stale goals cannot build up (TECH-STACK 7.1).
 */

export const KEY_NAMES_DEBOUNCE_MS = 600;

const keyNamesReplySchema = z.object({
  keyNames: z.array(z.string().trim().min(1).max(40)).min(1).max(5),
});

export interface KeyNamesAdapter {
  /** Called by the machine on every goal change. Fire and forget. */
  prepare(goal: string): void;
  /** The same work as a promise, for tests and a join-routine setup. */
  prepareNow(goal: string): Promise<string[]>;
  /** Cancels a pending preparation when the session screen closes. */
  dispose(): void;
}

export interface KeyNamesOptions {
  nano: Pick<NanoClient, "generate">;
  /** Receives the names with the goal they were prepared for. */
  onPrepared?: (goal: string, keyNames: string[]) => void;
  debounceMs?: number;
}

/** Trims, collapses whitespace, drops duplicates and caps the list. */
export function cleanKeyNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const name of names) {
    const value = name.trim().replace(/\s+/g, " ").slice(0, 40);
    if (value.length === 0) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(value);
    if (cleaned.length === 5) break;
  }
  return cleaned;
}

export function createKeyNamesAdapter(options: KeyNamesOptions): KeyNamesAdapter {
  const debounceMs = options.debounceMs ?? KEY_NAMES_DEBOUNCE_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let generation = 0;

  function cancelTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  async function run(goal: string, token: number): Promise<string[]> {
    try {
      const text = await options.nano.generate({
        schema: "key-names",
        prompt: buildKeyNamesPrompt(goal),
      });
      const parsed = keyNamesReplySchema.safeParse(parseModelJson(text));
      if (!parsed.success) return [];
      const names = cleanKeyNames(parsed.data.keyNames);
      if (token === generation && names.length > 0) options.onPrepared?.(goal, names);
      return names;
    } catch {
      // Key names are a quiet aid; a failed call leaves the line as it was.
      return [];
    }
  }

  return {
    prepare(goal) {
      cancelTimer();
      generation += 1;
      const token = generation;
      if (goal.trim().length === 0) return;
      timer = setTimeout(() => {
        timer = null;
        void run(goal, token);
      }, debounceMs);
    },

    prepareNow(goal) {
      cancelTimer();
      generation += 1;
      return run(goal, generation);
    },

    dispose() {
      cancelTimer();
      generation += 1;
    },
  };
}
