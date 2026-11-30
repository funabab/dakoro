import { describe, expect, it } from "vitest";
import { getNavScroll, INITIAL_NAV_SCROLL } from "./nav-scroll";

describe("landing navigation scroll state", () => {
  it("backs the wordmark past 24px and keeps the controls visible through 240px", () => {
    const atTop = getNavScroll(INITIAL_NAV_SCROLL, -14);
    expect(atTop).toEqual(INITIAL_NAV_SCROLL);
    expect(getNavScroll(atTop, 24).raised).toBe(false);
    expect(getNavScroll(atTop, 25)).toEqual({ anchor: 25, hidden: false, raised: true });
    expect(getNavScroll(atTop, 240).hidden).toBe(false);
  });

  it("hides on descent and shows on ascent after accumulating more than 6px", () => {
    const down = getNavScroll(INITIAL_NAV_SCROLL, 310);
    expect(down.hidden).toBe(true);
    const jitter = getNavScroll(down, 305);
    expect(jitter).toEqual(down);
    const up = getNavScroll(jitter, 303);
    expect(up.hidden).toBe(false);
    expect(getNavScroll(up, 313).hidden).toBe(true);
    expect(getNavScroll(down, 240).hidden).toBe(false);
  });
});
