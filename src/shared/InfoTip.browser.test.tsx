import { Modal } from "@heroui/react";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DESKTOP, mount, nextFrame, one, PHONE, textCentre } from "#test/layout";
import { InfoTip } from "./InfoTip";

const TEXT =
  "A check-in point, not a deadline. When time's up, Buddy asks how it went and offers more time.";

/**
 * The owner's info-tip rules (2026-11-29), measured in a real browser:
 * the (i) sits centred on its label within a pixel, a tip opened inside an
 * overlay paints above it, and a tip's words never break.
 */
describe("info tips: the icon sits centred on its label", () => {
  // Every label style that carries a tip: a page title, a card title, a
  // settings row and a small caption.
  const LABELS = [
    { name: "page title", className: "page__title" },
    { name: "settings row", className: "set-row__label" },
    { name: "list caption", className: "again__title" },
  ] as const;

  for (const viewport of [DESKTOP, PHONE]) {
    for (const label of LABELS) {
      it(`${label.name} at ${viewport.width}`, async () => {
        await mount(
          <p className={`${label.className} info-line`}>
            <span data-testid="label">How long</span>
            <InfoTip content={{ text: TEXT }} label="How long" />
          </p>,
          viewport,
        );
        const text = textCentre(one('[data-testid="label"]'));
        const icon = one(".info-tip svg").getBoundingClientRect();
        const iconCentre = icon.top + icon.height / 2;
        expect(Math.abs(iconCentre - text)).toBeLessThanOrEqual(1);
      });
    }
  }

  it("adds no height to the line it sits on", async () => {
    await mount(
      <div>
        <p className="set-row__label info-line" data-testid="with">
          <span>How long</span>
          <InfoTip content={{ text: TEXT }} label="How long" />
        </p>
        <p className="set-row__label info-line" data-testid="without">
          <span>How long</span>
        </p>
      </div>,
    );
    const withTip = one('[data-testid="with"]').getBoundingClientRect().height;
    const without = one('[data-testid="without"]').getBoundingClientRect().height;
    expect(Math.abs(withTip - without)).toBeLessThanOrEqual(0.5);
  });
});

describe("info tips: a tip opens above the overlay it was opened from", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`inside a modal, ${scheme}`, async () => {
      await mount(
        <Modal isOpen>
          <Modal.Backdrop>
            <Modal.Container placement="center" size="md">
              <Modal.Dialog aria-label="Start a session">
                <p className="info-line">
                  <span>Mode</span>
                  <InfoTip
                    content={{
                      lead: "How Buddy reacts when you drift.",
                      items: [
                        { label: "Relaxed", text: "never nudges." },
                        { label: "Focused", text: "nudges after 2 minutes off task." },
                      ],
                    }}
                    label="Mode"
                  />
                </p>
              </Modal.Dialog>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>,
        { scheme },
      );
      // Keyboard focus opens a tip as hover does, without depending on where
      // the pointer happened to be.
      await userEvent.keyboard("{Tab}");
      await expect.element(page.getByRole("button", { name: "About Mode" })).toHaveFocus();
      await expect.element(page.getByText("How Buddy reacts when you drift.")).toBeVisible();
      await nextFrame();

      const tip = one(".info-tip__tip");
      const rect = tip.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      // Nothing covers it, and it can be reached: it is not inert.
      expect(top && tip.contains(top)).toBe(true);
      expect(tip.closest("[inert]")).toBeNull();
    });
  }
});

describe("info tips: the words never break", () => {
  it("wraps only between words, in a column of at most 280px", async () => {
    await mount(
      <p className="info-line">
        <span>How long</span>
        <InfoTip content={{ text: TEXT }} label="How long" />
      </p>,
      PHONE,
    );
    await userEvent.keyboard("{Tab}");
    await expect.element(page.getByText(TEXT)).toBeVisible();
    const text = one(".info-tip__text");
    const style = getComputedStyle(text);
    expect(style.wordBreak).toBe("normal");
    expect(style.hyphens).toBe("manual");
    expect(["normal", "break-word"]).toContain(style.overflowWrap);
    // The words' own column, as laid out: the tip scales in, and a rect
    // taken mid-animation would measure the scale instead.
    expect(text.offsetWidth).toBeLessThanOrEqual(280);
  });
});
