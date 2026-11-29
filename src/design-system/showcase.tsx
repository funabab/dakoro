/* Dev-only showroom: needs every HeroUI component style. The route lazy-
   imports this file behind import.meta.env.DEV, so none of it ships. */
import "@heroui/styles";
import "../design-system/components.css";
import { Link, Toast, Typography } from "@heroui/react";
import type { ReactNode } from "react";
import { Actions, Feedback, Fields, Navigation, Surfaces } from "./showcase-components";
import { Palette, Treatments, TypeScale, UsageRules } from "./showcase-foundations";
import { Overlays } from "./showcase-overlays";
import { ThemeToggle } from "./theme";

const sections = [
  { id: "usage-rules", title: "Usage rules", content: <UsageRules /> },
  { id: "palette", title: "Colour", content: <Palette /> },
  { id: "type", title: "Type", content: <TypeScale /> },
  { id: "materials", title: "Materials", content: <Treatments /> },
  { id: "actions", title: "Actions", content: <Actions /> },
  { id: "surfaces", title: "Surfaces", content: <Surfaces /> },
  { id: "fields", title: "Fields", content: <Fields /> },
  { id: "navigation", title: "Navigation", content: <Navigation /> },
  { id: "overlays", title: "Overlays", content: <Overlays /> },
  { id: "feedback", title: "Feedback", content: <Feedback /> },
];

export default function DesignSystem() {
  return (
    <main className="mx-auto w-full max-w-7xl px-5 pt-8 pb-24 sm:px-10 sm:pt-14">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <h1 className="font-display text-display-l font-extrabold">Dakoro design system</h1>
        <ThemeToggle />
      </header>
      <nav aria-label="Design system sections" className="mt-8 flex flex-wrap gap-x-5 gap-y-2">
        {sections.map(({ id, title }) => (
          <Link key={id} href={`#${id}`}>
            {title}
          </Link>
        ))}
      </nav>
      {sections.map(({ id, title, content }) => (
        <Section id={id} key={id} title={title}>
          {content}
        </Section>
      ))}
      <Toast.Provider />
    </main>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const headingId = `${id}-title`;
  return (
    <section
      aria-labelledby={headingId}
      className="border-border mt-12 grid min-w-0 gap-5 border-t pt-6 lg:grid-cols-[11rem_minmax(0,1fr)]"
      id={id}
    >
      <Typography id={headingId} type="h2">
        {title}
      </Typography>
      <div className="grid min-w-0 gap-7">{children}</div>
    </section>
  );
}
