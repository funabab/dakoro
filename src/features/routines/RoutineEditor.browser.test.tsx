import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  type Box,
  boxOf,
  DESKTOP,
  mount,
  nextFrame,
  PHONE,
  scrollsSideways,
  shift,
} from "#test/layout";
import { newRoutineDefaults } from "./defaults";
import { RoutineEditor } from "./RoutineEditor";

/**
 * The routine editor's layout rule (owner, routines round): nothing in the
 * form moves while it is filled in. Every row keeps its box when the goal is
 * typed, when the place changes (Mode dims but keeps its row), and when Save
 * is pressed with something missing.
 */
const TODAY = "2026-11-30";

function rows(): Box[] {
  return [
    ...document.querySelectorAll(
      ".routine-form__field, .setup-row, .routine-form__col, .routine-form__actions",
    ),
  ].map(boxOf);
}

function expectStill(before: Box[], when: string) {
  const after = rows();
  expect(after.length, when).toBe(before.length);
  after.forEach((box, index) => {
    expect(shift(before[index] as Box, box), `row ${index} moved ${when}`).toBeLessThanOrEqual(0.5);
  });
}

describe("the routine editor: nothing moves while it is filled in", () => {
  for (const viewport of [DESKTOP, PHONE]) {
    it(`at ${viewport.width}`, async () => {
      await mount(
        <RoutineEditor
          defaults={newRoutineDefaults(TODAY)}
          example="Read one chapter"
          isOpen
          maxMinutes={180}
          onOpenChange={() => {}}
          onSave={() => {}}
          today={TODAY}
        />,
        viewport,
      );
      await expect.element(page.getByRole("dialog", { name: "New routine" })).toBeVisible();
      await nextFrame();
      const before = rows();
      expect(before.length).toBeGreaterThan(5);

      // Save with nothing typed: what's missing is said in room kept for it.
      await userEvent.click(page.getByRole("button", { name: "Create routine" }));
      await nextFrame();
      expectStill(before, "when Save showed what is missing");

      await userEvent.fill(
        page.getByPlaceholder("Read one chapter").first(),
        "Read one chapter of the novel",
      );
      await nextFrame();
      expectStill(before, "when the goal was typed");

      await userEvent.click(page.getByRole("radio", { name: /Offline/ }));
      await nextFrame();
      expectStill(before, "when the place changed to offline");

      await userEvent.click(page.getByRole("radio", { name: /This device/ }));
      await nextFrame();
      expectStill(before, "when the place changed back");
      expect(scrollsSideways()).toBe(false);
    });
  }
});
