import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { BrushstrokeProgress } from "./BrushstrokeProgress";
import { JarProgress } from "./JarProgress";
import { milestoneNote, percentOf } from "./shared";
import { TrailProgress } from "./TrailProgress";

// jsdom has no layout: stub the browser geometry the art measures.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  const proto = SVGElement.prototype as unknown as Record<string, unknown>;
  proto.getTotalLength ??= () => 100;
  proto.getPointAtLength ??= () => ({ x: 0, y: 0 });
});

afterEach(() => {
  cleanup();
});

describe("download progress helpers", () => {
  it("never rounds up to a percentage Chrome hasn't reached", () => {
    expect(percentOf(0.999)).toBe(99);
    expect(percentOf(0.42)).toBe(42);
    expect(percentOf(1.2)).toBe(100);
    expect(percentOf(-1)).toBe(0);
  });

  it("changes the note only at milestones", () => {
    expect(milestoneNote("downloading", 0.1)).toBe(milestoneNote("downloading", 0.24));
    expect(milestoneNote("downloading", 0.24)).not.toBe(milestoneNote("downloading", 0.25));
    expect(milestoneNote("starting", 0)).toMatch(/start/i);
  });
});

describe.each([
  ["brushstroke", BrushstrokeProgress],
  ["trail", TrailProgress],
  ["jar", JarProgress],
])("%s concept", (_name, Concept) => {
  it("exposes a labelled progressbar with the percentage", () => {
    render(<Concept fraction={0.42} label="Gemini Nano" motion="reduced" phase="downloading" />);
    const bar = screen.getByRole("progressbar", { name: "Gemini Nano" });
    expect(bar).toHaveAttribute("aria-valuenow", "42");
    expect(bar).toHaveAttribute("aria-valuetext", "42%");
  });

  it("reports no number while Chrome hasn't started or is unpacking", () => {
    for (const phase of ["starting", "finishing"] as const) {
      render(<Concept fraction={phase === "starting" ? 0 : 1} label="Voice" phase={phase} />);
      const bar = screen.getByRole("progressbar", { name: "Voice" });
      expect(bar).not.toHaveAttribute("aria-valuenow");
      cleanup();
    }
  });
});
