import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { cursorStateForTarget } from "./SiteCursor";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function host(html: string): Element {
  document.body.innerHTML = html;
  const el = document.body.firstElementChild;
  if (!(el instanceof Element)) {
    throw new Error("fixture did not render");
  }
  return el;
}

describe("cursorStateForTarget", () => {
  it("is default on plain content and on nothing", () => {
    const p = host("<p>hello</p>");
    expect(cursorStateForTarget(p, false)).toEqual({ kind: "default", label: null });
    expect(cursorStateForTarget(null, false)).toEqual({ kind: "default", label: null });
  });

  it("grows over links, buttons and their children", () => {
    const wrap = host('<div><a href="/">x<span id="inner">y</span></a></div>');
    const inner = wrap.querySelector("#inner");
    expect(cursorStateForTarget(inner, false)).toEqual({ kind: "hover", label: null });
    const btn = host("<button>Hi</button>");
    expect(cursorStateForTarget(btn, false)).toEqual({ kind: "hover", label: null });
  });

  it("hides the site cursor over the hero play region", () => {
    const wrap = host('<div class="hero-media"><span id="in">x</span></div>');
    const inner = wrap.querySelector("#in");
    expect(cursorStateForTarget(inner, false)).toEqual({ kind: "play", label: null });
  });

  it("keeps the system cursor over text fields", () => {
    const wrap = host('<div><label>name <input id="f" type="text" /></label></div>');
    const field = wrap.querySelector("#f");
    expect(cursorStateForTarget(field, false)).toEqual({ kind: "native", label: null });
  });

  it("reads the label pill from data-cursor-label", () => {
    const btn = host('<button data-cursor-label="Hi!">Say hi to Eri</button>');
    expect(cursorStateForTarget(btn, false)).toEqual({ kind: "label", label: "Hi!" });
  });

  it("falls back to default while the demo dialog is open", () => {
    const btn = host("<button>Hi</button>");
    expect(cursorStateForTarget(btn, true)).toEqual({ kind: "default", label: null });
    const label = host('<button data-cursor-label="Hi!">x</button>');
    expect(cursorStateForTarget(label, true)).toEqual({ kind: "default", label: null });
  });
});
