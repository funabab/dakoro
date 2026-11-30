import { describe, expect, it } from "vitest";
import { boxOf, DESKTOP, mount, one, PHONE, SMALL_PHONE } from "#test/layout";
import { CloudNoticeStep } from "./CloudNoticeStep";

/**
 * The notice a person acknowledges on a device without Gemini Nano (PRD
 * 9.1). It is a block of reading, so the layout rules are the reading ones:
 * nothing runs off the side, every row lines up, and the one button is
 * reachable without scrolling past anything hidden.
 */
describe("the cloud reader's notice", () => {
  for (const viewport of [DESKTOP, PHONE, SMALL_PHONE]) {
    for (const scheme of ["light", "dark"] as const) {
      it(`fits and lines up at ${viewport.width} in ${scheme}`, async () => {
        await mount(<CloudNoticeStep />, { ...viewport, scheme });

        // No sideways scroll, and nothing wider than the screen.
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport.width);
        const column = boxOf(one(".app-col"));
        expect(column.x).toBeGreaterThanOrEqual(0);
        expect(column.x + column.width).toBeLessThanOrEqual(viewport.width + 0.5);

        // Four rows, their icons on one vertical line and their text on another.
        const rows = [...document.querySelectorAll(".icon-rows__item")];
        expect(rows).toHaveLength(4);
        const icons = rows.map((row) => boxOf(one(".icon-rows__icon", row)));
        const bodies = rows.map((row) => boxOf(one(".icon-rows__body", row)));
        for (const icon of icons)
          expect(Math.abs(icon.x - (icons[0]?.x ?? 0))).toBeLessThanOrEqual(0.5);
        for (const body of bodies) {
          expect(Math.abs(body.x - (bodies[0]?.x ?? 0))).toBeLessThanOrEqual(0.5);
          expect(body.x + body.width).toBeLessThanOrEqual(viewport.width + 0.5);
        }
        // Rows never overlap: each starts at or below the end of the one before.
        const boxes = rows.map((row) => boxOf(row));
        for (let index = 1; index < boxes.length; index += 1) {
          const before = boxes[index - 1];
          const row = boxes[index];
          if (before && row) expect(row.y).toBeGreaterThanOrEqual(before.y + before.height - 0.5);
        }

        // The title is centred on the column, and the button sits under the rows.
        const title = boxOf(one("h1"));
        expect(
          Math.abs(title.x + title.width / 2 - (column.x + column.width / 2)),
        ).toBeLessThanOrEqual(1);
        const button = boxOf(one(".app-col__actions button"));
        const last = boxes.at(-1);
        if (last) expect(button.y).toBeGreaterThanOrEqual(last.y + last.height);
        expect(button.x).toBeGreaterThanOrEqual(0);
        expect(button.x + button.width).toBeLessThanOrEqual(viewport.width);
      });
    }
  }
});
