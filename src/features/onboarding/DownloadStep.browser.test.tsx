import { describe, expect, it } from "vitest";
import { type Box, boxOf, DESKTOP, mount, nextFrame, one, PHONE, shift } from "#test/layout";
import { DownloadStep } from "./DownloadStep";

/**
 * The owner's rule for the download composition (round 2): nothing jumps
 * between its phases. Every part keeps its box from before the download to
 * Continue, and when an attempt fails.
 */
const PARTS = ["title", "hint", "trail", "slot", "note"] as const;

function measure(): Record<(typeof PARTS)[number], Box> {
  return Object.fromEntries(
    PARTS.map((part) => [part, boxOf(one(`[data-part="${part}"]`))]),
  ) as Record<(typeof PARTS)[number], Box>;
}

const PHASES = [
  { phase: "before", fraction: 0 },
  { phase: "starting", fraction: 0 },
  { phase: "downloading", fraction: 0.07 },
  { phase: "downloading", fraction: 0.42 },
  { phase: "downloading", fraction: 1 },
  { phase: "finishing", fraction: 1 },
  { phase: "done", fraction: 1 },
  { phase: "error", fraction: 0.42 },
] as const;

describe("the download step never moves a box between phases", () => {
  for (const viewport of [DESKTOP, PHONE]) {
    for (const model of ["nano", "voice", "reader"] as const) {
      it(`${model} at ${viewport.width}`, async () => {
        const screen = await mount(
          <DownloadStep fraction={0} model={model} phase="before" />,
          viewport,
        );
        const first = measure();
        for (const { phase, fraction } of PHASES) {
          await screen.rerender(
            <DownloadStep
              error={
                phase === "error"
                  ? "Chrome stopped the download. Check your connection."
                  : undefined
              }
              fraction={fraction}
              model={model}
              phase={phase}
            />,
          );
          await nextFrame();
          const now = measure();
          for (const part of PARTS) {
            expect(
              shift(first[part], now[part]),
              `${part} moved at ${phase} ${fraction}`,
            ).toBeLessThanOrEqual(0.5);
          }
        }
      });
    }
  }
});
