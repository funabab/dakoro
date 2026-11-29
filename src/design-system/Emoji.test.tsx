import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Emoji } from "./Emoji";

let reduceMotion = false;
vi.mock("motion/react", () => ({
  useReducedMotion: () => reduceMotion,
}));

afterEach(() => {
  cleanup();
  reduceMotion = false;
});

function mockReducedMotion(reduce: boolean) {
  reduceMotion = reduce;
}

function srcFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      return srcFiles(full);
    }
    return /\.(tsx?|css)$/.test(entry) ? [full] : [];
  });
}

describe("Emoji", () => {
  it("leaves no raw emoji characters anywhere in src", () => {
    const pictographic =
      /(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2B00}-\u{2BFF}]|\u{FE0F}|\u{200D})/u;
    const offenders = srcFiles("src").filter((file) =>
      pictographic.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("renders the animated file by default with explicit size", () => {
    mockReducedMotion(false);
    render(<Emoji name="calm" />);
    const img = screen.getByRole("presentation", { hidden: true });
    expect(img).toHaveAttribute("src", "/emoji/calm.webp");
    expect(img).toHaveAttribute("width", "24");
    expect(img).toHaveAttribute("height", "24");
  });

  it("renders the static file under prefers-reduced-motion", () => {
    mockReducedMotion(true);
    render(<Emoji name="fire" size={18} />);
    expect(screen.getByRole("presentation", { hidden: true })).toHaveAttribute(
      "src",
      "/emoji/fire.svg",
    );
  });

  it("exposes an accessible name only when a label is given", () => {
    mockReducedMotion(false);
    const { rerender } = render(<Emoji label="Relieved face" name="calm" />);
    expect(screen.getByRole("img", { name: "Relieved face" })).toHaveAttribute(
      "src",
      "/emoji/calm.webp",
    );
    rerender(<Emoji name="calm" />);
    expect(screen.queryByRole("img")).toBeNull();
  });
});
