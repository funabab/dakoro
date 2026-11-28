import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  ClientOnly,
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ThemeProvider } from "../design-system/theme";
import themeInitScript from "../design-system/theme-init.js?raw";
import appCss from "../styles.css?url";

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
  // Placeholder until a real not-found page is designed.
  notFoundComponent: () => <main />,
});

// Every path prerendered with content in vite.config.ts. Keep this in sync
// with `pages` there: a path missing here renders an empty shell instead of
// its content, and a path listed here but not prerendered breaks hydration.
const PRERENDERED_PATHS = new Set(["/", "/privacy", "/terms"]);

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  // Normalise trailing slashes so "/privacy/" matches the "/privacy" entry.
  const pathname = useRouterState({
    select: (s) => s.location.pathname.replace(/\/+$/, "") || "/",
  });
  const outlet = (
    <ThemeProvider>
      <Outlet />
    </ThemeProvider>
  );
  return (
    <RootDocument>
      <QueryClientProvider client={queryClient}>
        {/*
          The prerendered SPA shell leaves the route area empty, while the
          prerendered content pages (/, /privacy, /terms) render the real
          tree on the server. Rendering routes only after hydration on the
          shell-served paths keeps the first client render identical to the
          shell, which avoids React hydration error #418 (TanStack Router
          issue #8473, open as of November 2026). The condition must read
          the same on the server prerender and on the client's first pass:
          the shell prerender carries the shell header (router.isShell()),
          and a hydrating client checks the request path. Simplify this
          once the upstream fix ships (re-verify with a repro first).
        */}
        {router.isShell() || !PRERENDERED_PATHS.has(pathname) ? (
          <ClientOnly fallback={null}>{outlet}</ClientOnly>
        ) : (
          outlet
        )}
      </QueryClientProvider>
    </RootDocument>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static, local theme script must run before hydration. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
