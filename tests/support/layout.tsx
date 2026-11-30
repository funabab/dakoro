import type { ReactNode } from "react";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
// The app's real stylesheets, as its routes load them: the base and tokens,
// then the app's own component set.
import "~/styles/global.css";
import "~/styles/app.css";

/**
 * Helpers for the browser-mode layout tests (TECH-STACK 11). They render a
 * real component with the app's real styles and measure what the browser
 * laid out.
 */

export const DESKTOP = { width: 1440, height: 900 } as const;
export const PHONE = { width: 390, height: 844 } as const;
export const SMALL_PHONE = { width: 360, height: 780 } as const;
export const TABLET = { width: 1024, height: 768 } as const;

export type Scheme = "light" | "dark";

/** Renders at a viewport size and colour scheme, and waits for the fonts. */
export async function mount(
  node: ReactNode,
  options: { width?: number; height?: number; scheme?: Scheme } = {},
) {
  await page.viewport(options.width ?? DESKTOP.width, options.height ?? DESKTOP.height);
  const scheme = options.scheme ?? "light";
  const root = document.documentElement;
  root.classList.remove(scheme === "dark" ? "light" : "dark");
  root.classList.add(scheme);
  root.setAttribute("data-theme", scheme);
  const screen = await render(node);
  // Line breaks and centring depend on the real fonts' metrics.
  await document.fonts.ready;
  await nextFrame();
  return screen;
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function boxOf(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

/** The first element matching a selector; fails the test when there is none. */
export function one<T extends Element = HTMLElement>(
  selector: string,
  within: ParentNode = document,
): T {
  const found = within.querySelector<T>(selector);
  if (!found) throw new Error(`Nothing matches ${selector}`);
  return found;
}

/** How far a box moved or changed size, at most, between two measurements. */
export function shift(before: Box, after: Box): number {
  return Math.max(
    Math.abs(before.x - after.x),
    Math.abs(before.y - after.y),
    Math.abs(before.width - after.width),
    Math.abs(before.height - after.height),
  );
}

/**
 * The words of a text block, grouped into the lines the browser broke them
 * into. Each word is measured with a Range, so this sees the real wrapping.
 */
export function linesOf(element: Element): string[][] {
  const lines: { top: number; words: string[] }[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    for (const match of text.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rect = range.getClientRects()[0];
      if (!rect || rect.width === 0) continue;
      const line = lines.find((candidate) => Math.abs(candidate.top - rect.top) < rect.height / 2);
      if (line) line.words.push(match[0]);
      else lines.push({ top: rect.top, words: [match[0]] });
    }
  }
  return lines.sort((a, b) => a.top - b.top).map((line) => line.words);
}

/** True when a block of two or more lines ends on a line of one word. */
export function endsOnOneWord(element: Element): boolean {
  const lines = linesOf(element);
  return lines.length >= 2 && (lines.at(-1)?.length ?? 0) === 1;
}

/** The vertical centre of an element's own text, measured over the text itself. */
export function textCentre(element: Element): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  const rect = range.getBoundingClientRect();
  return rect.top + rect.height / 2;
}

/** Whether the page can be scrolled sideways. */
export function scrollsSideways(): boolean {
  const root = document.documentElement;
  return root.scrollWidth > root.clientWidth + 1;
}
