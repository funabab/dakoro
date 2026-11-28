import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  ClientOnly,
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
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

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <RootDocument>
      <QueryClientProvider client={queryClient}>
        {/*
          The prerendered SPA shell leaves the route area empty. Rendering
          routes only after hydration keeps the first client render identical
          to the shell, which avoids React hydration error #418 (TanStack
          Router issue #8473, open as of November 2026). Remove this once the
          upstream fix ships.
        */}
        <ClientOnly fallback={null}>
          <ThemeProvider>
            <Outlet />
          </ThemeProvider>
        </ClientOnly>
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
