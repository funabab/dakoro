import { describe, expect, it } from "vitest";
import { DESKTOP, endsOnOneWord, mount, PHONE, SMALL_PHONE, TABLET } from "#test/layout";
import { ActivityPage } from "../features/activity/ActivityPage";
import { ErrorState } from "../features/errors/ErrorState";
import { CannotRunNanoStep } from "../features/onboarding/CannotRunNanoStep";
import { DownloadStep } from "../features/onboarding/DownloadStep";
import { PromptApiMissingStep } from "../features/onboarding/PromptApiMissingStep";
import { SpeechStep } from "../features/onboarding/SpeechStep";
import { RoutinesPage } from "../features/routines/RoutinesPage";
import { SetupModal } from "../features/session-setup/SetupModal";
import { ConfirmDialog } from "./ConfirmDialog";

/**
 * The owner's text-balance rule (2026-11-29): no block of two or more lines
 * ends on a single word. Headings and short centred text are balanced,
 * paragraphs are `pretty`, and words never break. Checked over the screens
 * whose text is centred or short: the onboarding steps, the empty and error
 * states, and the dialogs, at desktop, tablet and two phone widths. The
 * dashboard, the session stage and Settings carry the same check in their
 * own layout tests.
 */
const SCREENS: { name: string; node: React.ReactNode; selectors: string[] }[] = [
  {
    name: "the Prompt API step",
    node: <PromptApiMissingStep />,
    selectors: ["h1", "p", "li"],
  },
  {
    name: "the can't-run step",
    node: <CannotRunNanoStep reasons={[]} />,
    // The line that carries Chrome's internals address is a label and one
    // unbreakable address, not a sentence.
    selectors: ["h1", "p:not(:has(code, button))", "li"],
  },
  {
    name: "the download step",
    node: <DownloadStep fraction={0} model="nano" phase="before" />,
    selectors: [".dlc__title", ".dlc__hint", ".dl__note"],
  },
  {
    name: "a failed download",
    node: (
      <DownloadStep
        error="Chrome stopped the download. Check your connection and try again."
        fraction={0.4}
        model="voice"
        phase="error"
      />
    ),
    selectors: [".dlc__title", ".dlc__hint", ".dl__note"],
  },
  {
    name: "the speech step",
    node: <SpeechStep install={async () => true} onComplete={() => {}} />,
    selectors: [".dlc__title", ".dlc__hint", ".dl__note"],
  },
  {
    name: "routines, empty",
    node: <RoutinesPage listings={[]} now={0} status="ready" />,
    selectors: [".page-empty__title", ".page-empty__text"],
  },
  {
    name: "routines, failed",
    node: <RoutinesPage listings={[]} now={0} status="error" />,
    selectors: [".page-empty__title", ".page-empty__text"],
  },
  {
    name: "routines, offline",
    node: <RoutinesPage listings={[]} now={0} offline status="ready" />,
    selectors: [".routine-note"],
  },
  {
    name: "activity, empty",
    node: (
      <ActivityPage
        buddyAvatar={{ kind: "eri" }}
        items={[]}
        loadingMore={false}
        nextBefore={false}
        onLoadEarlier={() => {}}
        onRetry={() => {}}
        sessions={[]}
        status="ready"
        summary={null}
      />
    ),
    selectors: [".page-empty__title", ".page-empty__text", ".eri-empty__title", ".eri-empty__text"],
  },
  {
    name: "activity, failed",
    node: (
      <ActivityPage
        buddyAvatar={{ kind: "eri" }}
        items={[]}
        loadingMore={false}
        nextBefore={false}
        onLoadEarlier={() => {}}
        onRetry={() => {}}
        sessions={[]}
        status="error"
        summary={null}
      />
    ),
    selectors: [".page-empty__title", ".page-empty__text"],
  },
  {
    name: "the Start session window",
    node: (
      <SetupModal
        defaults={{ where: "device", minutes: 25, mode: "relaxed" }}
        isOpen
        maxMinutes={180}
        onOpenChange={() => {}}
        onStart={() => {}}
      />
    ),
    selectors: [".setup-modal__title", ".setup-row__label"],
  },
  {
    name: "a session in progress elsewhere",
    node: (
      <SetupModal
        defaults={{ where: "device", minutes: 25, mode: "relaxed" }}
        isOpen
        maxMinutes={180}
        onOpenChange={() => {}}
        onStart={() => {}}
        running="Thesis chapter 3: tighten the argument in the second half"
      />
    ),
    selectors: [".setup-modal__title", ".setup-running"],
  },
  {
    name: "the 404",
    node: (
      <ErrorState headingId="not-found-title" pose="lost" title="This page isn't here">
        The link may be old, or the page may have moved.
      </ErrorState>
    ),
    selectors: [".error-state__title", ".error-state__text"],
  },
  {
    name: "a full-page error",
    node: (
      <ErrorState headingId="root-error-title" pose="sad" title="Something went wrong">
        Dakoro hit a problem it couldn&apos;t get past. Try again; if it keeps happening, reload the
        page.
      </ErrorState>
    ),
    selectors: [".error-state__title", ".error-state__text"],
  },
  {
    name: "the delete confirmation, failed part-way",
    node: (
      <ConfirmDialog
        confirm="Delete account and data"
        error="Deleting stopped part-way. Some of your data is already deleted and can't be brought back. Try again to delete the rest."
        isOpen
        onConfirm={() => {}}
        onOpenChange={() => {}}
        title="Delete your account and data?"
      >
        Sessions, activity, routines, awards and settings go for good. The downloaded models stay in
        this browser.
      </ConfirmDialog>
    ),
    selectors: [".alert-dialog__heading", ".confirm p"],
  },
];

describe("no block of text ends on a single word", () => {
  for (const viewport of [DESKTOP, TABLET, PHONE, SMALL_PHONE]) {
    for (const screen of SCREENS) {
      it(`${screen.name} at ${viewport.width}`, async () => {
        await mount(screen.node, viewport);
        let checked = 0;
        for (const selector of screen.selectors) {
          for (const block of document.querySelectorAll(selector)) {
            if (!block.textContent?.trim()) continue;
            checked += 1;
            expect(endsOnOneWord(block), `${selector}: “${block.textContent}”`).toBe(false);
            // Words never break: no hyphenation, no breaking inside a word.
            const style = getComputedStyle(block);
            expect(style.hyphens, selector).toBe("manual");
            expect(style.wordBreak, selector).not.toBe("break-all");
          }
        }
        expect(checked, "the screen rendered the text this test is about").toBeGreaterThan(0);
      });
    }
  }
});
