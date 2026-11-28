import { createFileRoute, notFound } from "@tanstack/react-router";
import { lazy } from "react";

export const Route = createFileRoute("/design-system")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      throw notFound();
    }
  },
  component: import.meta.env.DEV ? lazy(() => import("../design-system/showcase")) : undefined,
  wrapInSuspense: import.meta.env.DEV,
});
