import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/app")({
  // The app is client-only: its loaders must never run during a prerender,
  // and its match takes the ClientOnly path if it is ever prerendered.
  ssr: false,
  component: () => <main />,
});
