import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { boxOf, DESKTOP, mount, one, PHONE, scrollsSideways } from "#test/layout";
import { NotFoundPage } from "./NotFoundPage";

/** The public 404, through the same root not-found hook the app uses. */
function PublicNotFound() {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    notFoundComponent: () => <NotFoundPage />,
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => null,
  });
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/app",
    component: () => null,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, appRoute]),
    history: createMemoryHistory({ initialEntries: ["/missing"] }),
    scrollRestoration: false,
  });
  return <RouterProvider router={router} />;
}

/**
 * The 404's layout rule: the state sits in the middle of the viewport with
 * room around it, at a desktop and a phone, in both themes, and nothing
 * runs off the side.
 */
describe("the 404 page", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const viewport of [DESKTOP, PHONE]) {
      it(`is centred and fits at ${viewport.width} in ${scheme}`, async () => {
        await mount(<PublicNotFound />, { ...viewport, scheme });

        expect(scrollsSideways()).toBe(false);
        expect(one(".error-state__title").textContent).toBe("This page isn't here");

        const page = one(".error-page--public").getBoundingClientRect();
        expect(page.height).toBeGreaterThanOrEqual(viewport.height - 1);

        const state = one(".error-state").getBoundingClientRect();
        expect(state.left).toBeGreaterThanOrEqual(0);
        expect(state.right).toBeLessThanOrEqual(viewport.width + 1);
        expect(Math.abs(state.left + state.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);

        // Eri is a real, visible size, not a collapsed empty box.
        expect(boxOf(one(".error-state__eri")).width).toBeGreaterThan(100);
      });
    }
  }
});
