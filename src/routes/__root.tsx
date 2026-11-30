import { Button } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  ClientOnly,
  createRootRouteWithContext,
  type ErrorComponentProps,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useRouter,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ThemeProvider } from "../design-system/theme";
import themeInitScript from "../design-system/theme-init.js?raw";
import { ErrorState } from "../features/errors/ErrorState";
import { NotFoundPage } from "../features/errors/NotFoundPage";
import { PublicPage } from "../features/errors/PublicPage";
import appCss from "../styles/global.css?url";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Dakoro" },
      { name: "description", content: "A focus companion that keeps you company while you work." },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
  errorComponent: RootError,
  notFoundComponent: RootNotFound,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  // Whether this document already contains the routes' prerendered HTML.
  // During the shell prerender the router knows; on a client's first pass
  // read the marker the content prerender wrote, because the dev server
  // serves every path as the shell even when the build prerenders it.
  const prerendered =
    typeof document === "undefined"
      ? !router.isShell()
      : document.body.dataset.prerendered === "true";
  const outlet = (
    <ThemeProvider>
      <Outlet />
    </ThemeProvider>
  );
  return (
    <RootDocument prerendered={prerendered}>
      <QueryClientProvider client={queryClient}>
        {/*
          The prerendered SPA shell leaves the route area empty, while the
          prerendered content pages (/, /privacy, /terms) render the real
          tree on the server. Rendering routes only after hydration on the
          shell leaves the first client render identical to the served
          shell, which avoids React hydration error #418 (TanStack Router
          issue #8473, open as of November 2026). Simplify this once the
          upstream fix ships (re-verify with a repro first).
        */}
        {prerendered ? outlet : <ClientOnly fallback={null}>{outlet}</ClientOnly>}
      </QueryClientProvider>
    </RootDocument>
  );
}

/**
 * The root error boundary replaces the root component, so it brings the
 * document with it. The page is the public one: an error can land before
 * the app has an account or a shell.
 */
function RootError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <RootDocument prerendered={false}>
      <ThemeProvider>
        <PublicPage>
          <ErrorState
            actions={
              <>
                <Button
                  onPress={() => {
                    reset();
                    void router.invalidate();
                  }}
                  size="lg"
                  variant="primary"
                >
                  Try again
                </Button>
                <Link className={buttonVariants({ size: "lg", variant: "secondary" })} to="/">
                  Go home
                </Link>
              </>
            }
            headingId="root-error-title"
            pose="sad"
            title="Something went wrong"
          >
            Dakoro hit a problem it couldn&apos;t get past. Try&nbsp;again; if it keeps happening,
            reload the page.
          </ErrorState>
        </PublicPage>
      </ThemeProvider>
    </RootDocument>
  );
}

/**
 * The public 404. Unlike the error boundary, the not-found component is
 * rendered inside the root component's Outlet, so the document and the
 * theme provider are already around it.
 */
function RootNotFound() {
  return <NotFoundPage />;
}

function RootDocument({ children, prerendered }: { children: ReactNode; prerendered: boolean }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static, local theme script must run before hydration. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <HeadContent />
      </head>
      <body data-prerendered={prerendered ? "true" : undefined}>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
