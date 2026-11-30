import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  type Box,
  boxOf,
  DESKTOP,
  mount,
  nextFrame,
  one,
  PHONE,
  scrollsSideways,
  shift,
} from "#test/layout";
import { BuddySetupStep } from "./BuddySetupStep";

/**
 * Buddy setup's layout rule: nothing jumps. The face, the title, the name
 * field and the buttons keep their boxes while the name is typed and when a
 * save fails and says so.
 */
const PARTS = [".buddy-step__face", ".app-title", ".buddy-step__name", ".buddy-step__actions"];
const measure = (): Box[] => PARTS.map((selector) => boxOf(one(selector)));

function expectStill(before: Box[], when: string) {
  measure().forEach((box, index) => {
    expect(shift(before[index] as Box, box), `${PARTS[index]} moved ${when}`).toBeLessThanOrEqual(
      0.5,
    );
  });
}

describe("Buddy setup: nothing jumps", () => {
  for (const viewport of [DESKTOP, PHONE]) {
    it(`at ${viewport.width}`, async () => {
      await mount(
        <BuddySetupStep
          onSave={async () => {
            throw new Error("offline");
          }}
        />,
        viewport,
      );
      const before = measure();

      await userEvent.fill(one(".buddy-step__name input"), "Tola Adeyemi");
      await nextFrame();
      expectStill(before, "when the name was typed");

      await userEvent.click(page.getByRole("button", { name: "Continue" }));
      await expect
        .poll(() => one(".buddy-step__problem").textContent)
        .toContain("Buddy couldn't save that");
      await nextFrame();
      expectStill(before, "when the save failed");
      expect(scrollsSideways()).toBe(false);
    });
  }
});
