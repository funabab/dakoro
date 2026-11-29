import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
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

  it("changes the live line only at milestones", () => {
    expect(milestoneNote("downloading", 0.1)).toBe(milestoneNote("downloading", 0.24));
    expect(milestoneNote("downloading", 0.24)).not.toBe(milestoneNote("downloading", 0.25));
    expect(milestoneNote("starting", 0)).toMatch(/start/i);
  });
});

describe("TrailProgress", () => {
  const action = <button type="button">Continue</button>;

  it("exposes a labelled progressbar with the percentage", () => {
    render(
      <TrailProgress fraction={0.42} label="Gemini Nano" motion="reduced" phase="downloading" />,
    );
    const bar = screen.getByRole("progressbar", { name: "Gemini Nano" });
    expect(bar).toHaveAttribute("aria-valuenow", "42");
    expect(bar).toHaveAttribute("aria-valuetext", "42%");
  });

  it("reports no number while Chrome hasn't started or is unpacking", () => {
    for (const phase of ["starting", "finishing"] as const) {
      render(<TrailProgress fraction={phase === "starting" ? 0 : 1} label="Voice" phase={phase} />);
      const bar = screen.getByRole("progressbar", { name: "Voice" });
      expect(bar).not.toHaveAttribute("aria-valuenow");
      cleanup();
    }
  });

  it("offers the action only before the download and when it is done", () => {
    const props = { action, label: "Gemini Nano", motion: "reduced" } as const;
    const { rerender } = render(<TrailProgress {...props} fraction={0} phase="idle" />);
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
    rerender(<TrailProgress {...props} fraction={0.5} phase="downloading" />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<TrailProgress {...props} fraction={1} phase="done" />);
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
  });

  it("keeps the action outside the progressbar, whose children are presentational", () => {
    render(<TrailProgress action={action} fraction={1} label="Gemini Nano" phase="done" />);
    const bar = screen.getByRole("progressbar", { name: "Gemini Nano" });
    expect(bar.contains(screen.getByRole("button", { name: "Continue" }))).toBe(false);
  });

  /** The pose (and walk frame) of each picture that is marked as showing. */
  const showing = (container: HTMLElement) =>
    [...container.querySelectorAll(".trail__eri picture[data-active]")].map(
      (picture) =>
        `${
          picture
            .querySelector("img")
            ?.getAttribute("src")
            ?.match(/eri-[a-z-]+?(?=-\d+w)/)?.[0]
        }${picture.hasAttribute("data-frame") ? `:${picture.getAttribute("data-frame")}` : ""}`,
    );

  it("walks with the two walk frames while downloading, and only then", () => {
    const props = { label: "Gemini Nano", motion: "reduced" } as const;
    const { container, rerender } = render(<TrailProgress {...props} fraction={0} phase="idle" />);
    expect(showing(container)).toEqual(["eri-wave"]);
    rerender(<TrailProgress {...props} fraction={0} phase="starting" />);
    expect(showing(container)).toEqual(["eri-think"]);
    rerender(<TrailProgress {...props} fraction={0.4} phase="downloading" />);
    // Both frames belong to the pose; CSS shows one at a time.
    expect(showing(container)).toEqual(["eri-walk-a:a", "eri-walk-b:b"]);
    rerender(<TrailProgress {...props} fraction={1} phase="done" />);
    expect(showing(container)).toEqual(["eri-cheer"]);
  });

  it("shows the oops pose at the start when the step failed", () => {
    const { container } = render(
      <TrailProgress failed fraction={0} label="Speech pack install" phase="idle" />,
    );
    expect(showing(container)).toEqual(["eri-oops"]);
  });

  it("draws every trail pose from the app's pose set, with AVIF", () => {
    const { container } = render(<TrailProgress fraction={0} label="Gemini Nano" phase="idle" />);
    const pictures = [...container.querySelectorAll(".trail__eri picture")];
    expect(pictures).toHaveLength(6);
    for (const picture of pictures) {
      expect(picture.querySelector('source[type="image/avif"]')).not.toBeNull();
      expect(picture.querySelector("img")?.getAttribute("src")).toContain("/assets/eri/");
    }
  });
});
