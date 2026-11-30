// @vitest-environment node
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { SiteNav } from "./SiteNav";

it("prerenders the closed nav and desktop fallback without browser globals", () => {
  const html = renderToString(<SiteNav />);
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain('aria-controls="dakoro-site-menu"');
  expect(html).toContain('aria-label="Dakoro home"');
  expect(html).toContain('href="/app"');
  expect(html).toContain("Meet Buddy");
  expect(html).not.toContain('role="dialog"');
});
