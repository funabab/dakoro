import { describe, expect, it } from "vitest";
import { boxOf, DESKTOP, mount, nextFrame, one, PHONE, SMALL_PHONE } from "#test/layout";
import { CloudLimitDialog } from "./CloudLimitDialog";

/**
 * The "free AI limit" dialog (PRD 9.6, 9.7) is a finished piece of the app,
 * not an error box: it sits inside the screen at every width, Eri and the
 * title are centred on it, nothing overlaps, and the buttons are reachable.
 */
describe("the cloud limit dialog", () => {
  for (const viewport of [DESKTOP, PHONE, SMALL_PHONE]) {
    for (const scheme of ["light", "dark"] as const) {
      for (const kind of ["watching", "judge"] as const) {
        it(`${kind} fits and is centred at ${viewport.width} in ${scheme}`, async () => {
          await mount(
            <CloudLimitDialog
              kind={kind}
              onClose={() => undefined}
              onPrimary={() => undefined}
              withoutNano
            />,
            { ...viewport, scheme },
          );
          await nextFrame();
          // The dialog animates in; measure once it has settled.
          await new Promise((resolve) => setTimeout(resolve, 450));

          const dialog = boxOf(one(".limit-dialog", document.body));
          expect(dialog.x).toBeGreaterThanOrEqual(0);
          expect(dialog.y).toBeGreaterThanOrEqual(0);
          expect(dialog.x + dialog.width).toBeLessThanOrEqual(viewport.width + 0.5);
          expect(dialog.y + dialog.height).toBeLessThanOrEqual(viewport.height + 0.5);
          expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport.width);
          // Centred on the screen, left to right.
          expect(Math.abs(dialog.x + dialog.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);

          const centre = dialog.x + dialog.width / 2;
          const eri = boxOf(one(".limit-dialog__head .app-eri__img", document.body));
          const title = boxOf(one(".limit-dialog__title", document.body));
          expect(Math.abs(eri.x + eri.width / 2 - centre)).toBeLessThanOrEqual(1.5);
          expect(Math.abs(title.x + title.width / 2 - centre)).toBeLessThanOrEqual(1.5);

          // Eri, title, text, buttons: each under the one before, none overlapping.
          const body = boxOf(one(".limit-dialog__body", document.body));
          const actions = boxOf(one(".limit-dialog__actions", document.body));
          expect(title.y).toBeGreaterThanOrEqual(eri.y + eri.height - 0.5);
          expect(body.y).toBeGreaterThanOrEqual(title.y + title.height - 0.5);
          expect(actions.y).toBeGreaterThanOrEqual(body.y + body.height - 0.5);

          // Every button is whole, inside the dialog, and they don't overlap.
          const buttons = [...document.body.querySelectorAll(".limit-dialog__actions button")].map(
            boxOf,
          );
          expect(buttons).toHaveLength(kind === "watching" ? 2 : 1);
          for (const button of buttons) {
            expect(button.x).toBeGreaterThanOrEqual(dialog.x);
            expect(button.x + button.width).toBeLessThanOrEqual(dialog.x + dialog.width + 0.5);
            expect(button.height).toBeGreaterThanOrEqual(36);
          }
          const [first, second] = buttons;
          if (first && second) {
            const sideBySide =
              first.x + first.width <= second.x + 0.5 || second.x + second.width <= first.x + 0.5;
            const stacked =
              first.y + first.height <= second.y + 0.5 || second.y + second.height <= first.y + 0.5;
            expect(sideBySide || stacked).toBe(true);
          }
        });
      }
    }
  }
});
