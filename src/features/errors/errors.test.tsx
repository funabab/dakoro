import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ErrorState } from "./ErrorState";
import { NotFoundPage } from "./NotFoundPage";
import { PublicPage } from "./PublicPage";

afterEach(cleanup);

/** A tiny router with the destinations the error pages link to. */
function renderPage(node: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <>{node}</>,
  });
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/app",
    component: () => null,
  });
  const dashboardRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "dashboard",
    component: () => null,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, appRoute.addChildren([dashboardRoute])]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    scrollRestoration: false,
  });
  return render(<RouterProvider router={router} />);
}

describe("the 404 page", () => {
  it("shows Eri lost, the line and the two public ways out", async () => {
    const { container } = renderPage(<NotFoundPage />);
    expect(
      await screen.findByRole("heading", { name: "This page isn't here" }),
    ).toBeInTheDocument();
    expect(screen.getByText("The link may be old, or the page may have moved.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Open Dakoro" })).toHaveAttribute("href", "/app");

    const art = container.querySelector(".error-state__eri");
    expect(art).toHaveAttribute("aria-hidden", "true");
    expect(art?.querySelector("img")?.getAttribute("src")).toContain("eri-lost");
  });

  it("inside the app, offers the dashboard and keeps the shell's way home", async () => {
    renderPage(<NotFoundPage inApp />);
    expect(
      await screen.findByRole("heading", { name: "This page isn't here" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute(
      "href",
      "/app/dashboard",
    );
    expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "Open Dakoro" })).toBeNull();
  });
});

describe("the full-page error", () => {
  it("shows Eri sad with the copy and the way out", async () => {
    const { container } = renderPage(
      <PublicPage>
        <ErrorState
          actions={<button type="button">Try again</button>}
          headingId="root-error-title"
          pose="sad"
          title="Something went wrong"
        >
          Dakoro hit a problem it couldn&apos;t get past.
        </ErrorState>
      </PublicPage>,
    );

    expect(
      await screen.findByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Dakoro hit a problem it couldn't get past.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(container.querySelector(".error-state__eri img")?.getAttribute("src")).toContain(
      "eri-sad",
    );
  });
});
