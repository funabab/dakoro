import { LandingPageShell } from "../landing/LandingPageShell";
import { CREDIT_GROUPS, CREDITS_CONTACT, CREDITS_INTRO, type Credit, OWN_WORK } from "./credits";

/**
 * Credits and licences: everything Dakoro ships, runs on or was made with
 * that someone else made, from the same list `CREDITS.md` is written from
 * (`credits.ts`). A public, prerendered page in the same quiet prose as
 * /privacy and /terms; the site footer and Settings both link here. It is
 * also what lets the CC BY artwork ship at all (`config/credit-styles.ts`).
 */
export function CreditsPage() {
  return (
    <LandingPageShell title="Credits">
      <p className="text-body-l font-bold">{CREDITS_INTRO}</p>

      {CREDIT_GROUPS.map((group) => (
        <section aria-labelledby={`credits-${group.id}`} className="credits" key={group.id}>
          <h2 id={`credits-${group.id}`}>{group.title}</h2>
          <p>{group.lead}</p>
          <ul className="credits__list">
            {group.credits.map((credit) => (
              <CreditRow credit={credit} key={credit.name} />
            ))}
          </ul>
          {group.note ? <p className="credits__note">{group.note}</p> : null}
        </section>
      ))}

      <h2>{OWN_WORK.title}</h2>
      <p>
        {OWN_WORK.text} The source code is on <a href={OWN_WORK.sourceUrl}>GitHub</a>.
      </p>

      <h2>Something missing?</h2>
      <p>If your work is here without the right credit, write to {CREDITS_CONTACT}.</p>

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
