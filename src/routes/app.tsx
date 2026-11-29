import { createFileRoute } from "@tanstack/react-router";
import "../app/app.css";
import { AuthProvider } from "../app/auth/AuthProvider";
import { AppGate, AppGateProvider } from "../app/gate/AppGate";

export const Route = createFileRoute("/app")({
  // The whole app subtree is client-only: its loaders must never run during a
  // prerender, and its match takes the ClientOnly path if it is ever
  // prerendered. Children inherit this (TanStack selective SSR).
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dakoro" },
      // A private app: keep it out of search results.
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AppLayout,
});

function AppLayout() {
  return (
    <AuthProvider>
      <AppGateProvider>
        <AppGate />
      </AppGateProvider>
    </AuthProvider>
  );
}
