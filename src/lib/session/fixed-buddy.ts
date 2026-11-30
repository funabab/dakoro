import type { BuddyReplyInput } from "~/features/session/machine/types";
import type { BuddyReplies } from "./buddy";

/**
 * Buddy's lines on a device without Gemini Nano (PRD 9.4, 9.7). There, what
 * a person says or types to Buddy would have to go to the cloud to be
 * answered, so Buddy does not ask and does not converse: these lines are
 * fixed copy, spoken by the on-device voice as usual. A few of each, so two
 * sessions in a row don't sound word for word the same.
 */
export const FIXED_BUDDY_LINES: Record<BuddyReplyInput["kind"], readonly string[]> = {
  // No plan is asked for on this route; the line is here so every kind has one.
  plan: ["Let's get started.", "Off we go.", "Right, let's begin."],
  encouragement: [
    "I noticed this one isn't finished yet. That's all right: you showed up and put the time in.",
    "Not done yet, and that's okay. The work you did still counts.",
    "This one's still open. No harm done; you can pick it up from here.",
  ],
  congratulation: [
    "Well done. You finished what you set out to do.",
    "That's it, finished. Nicely done.",
    "You did it. That one's done.",
  ],
};

export function createFixedBuddyReplies(
  options: { random?: () => number } = {},
): BuddyReplies & { line(kind: BuddyReplyInput["kind"]): string } {
  const random = options.random ?? Math.random;
  const last = new Map<BuddyReplyInput["kind"], number>();

  function line(kind: BuddyReplyInput["kind"]): string {
    const lines = FIXED_BUDDY_LINES[kind];
    let index = Math.min(lines.length - 1, Math.floor(random() * lines.length));
    // Never the same line twice running.
    if (index === last.get(kind)) index = (index + 1) % lines.length;
    last.set(kind, index);
    return lines[index] ?? "";
  }

  return {
    line,
    // The machine speaks and shows the reply it is given; nothing is
    // generated, so there is nothing to stream, abandon or cancel.
    async reply(input) {
      return line(input.kind);
    },
    cancel() {},
  };
}
