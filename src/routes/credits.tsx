import { createFileRoute } from "@tanstack/react-router";
import { CREDIT_GROUPS, type Credit } from "../landing-page/credits";
import { LandingPageShell } from "../landing-page/LandingPageShell";
import { pageHead } from "../landing-page/site-head";

export const Route = createFileRoute("/credits")({
  head: () =>
    pageHead({
      title: "Dakoro · Credits",
      description:
        "The artists, fonts, emoji and open-source software Dakoro is made with, and their licences.",
      path: "/credits",
    }),
  component: CreditsPage,
});

/**
 * Credits and licences: everything Dakoro ships or was made with that
 * someone else made. A public, prerendered page in the same quiet prose as
 * /privacy and /terms; the site footer and Settings both link here. It is
 * also what lets the CC BY artwork ship at all (`config/credit-styles.ts`).
 */
function CreditsPage() {
  return (
    <LandingPageShell title="Credits">
      <p className="text-body-l font-bold">
        Dakoro stands on other people&apos;s work. Here is who made what, and the licence each piece
        comes under.
      </p>

      {CREDIT_GROUPS.map((group) => (
        <section aria-labelledby={`credits-${group.id}`} className="credits" key={group.id}>
          <h2 id={`credits-${group.id}`}>{group.title}</h2>
          <p>{group.lead}</p>
          <ul className="credits__list">
            {group.credits.map((credit) => (
              <CreditRow credit={credit} key={credit.name} />
            ))}
          </ul>
        </section>
      ))}

      <h2>Dakoro&apos;s own</h2>
      <p>
        Eri the mascot, the achievement badges, the paintings on the home page and the calming music
        were made for Dakoro. The source code is on{" "}
        <a href="https://github.com/funabab/dakoro">GitHub</a>.
      </p>

      <h2>Something missing?</h2>
      <p>If your work is here without the right credit, write to hello@devfunsho.me.</p>

      <p className="text-small text-[var(--muted)]">Last updated 30 November 2026.</p>
    </LandingPageShell>
  );
}

function CreditRow({ credit }: { credit: Credit }) {
  return (
    <li className="credits__item">
      <p className="credits__name">
        {credit.source ? (
          <a href={credit.source} rel="noreferrer">
            {credit.name}
          </a>
        ) : (
          credit.name
        )}
        <span className="credits__by"> by {credit.by}</span>
      </p>
      <p className="credits__facts">
        {credit.use ? <span>{credit.use} · </span> : null}
        {credit.licenceUrl ? (
          <a href={credit.licenceUrl} rel="license noreferrer">
            {credit.licence}
          </a>
        ) : (
          credit.licence
        )}
      </p>
    </li>
  );
}
