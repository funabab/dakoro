import { createFileRoute } from "@tanstack/react-router";
import { LandingPageShell } from "../landing-page/LandingPageShell";
import { pageHead } from "../landing-page/site-head";

export const Route = createFileRoute("/privacy")({
  head: () =>
    pageHead({
      title: "Dakoro · Privacy",
      description:
        "Screenshots never leave your device. What Dakoro keeps, what goes to the cloud judge, and what never leaves your computer.",
      path: "/privacy",
    }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LandingPageShell title="Privacy">
      <p className="text-body-l font-bold">
        The short version: screenshots never leave your device.
      </p>

      <h2>What stays on your device</h2>
      <p>
        Screenshots of your screen, your plan, what you say to Buddy, and your answer to “What got
        in the way?” never leave your computer. The screenshots are read on your device by the AI
        built into Chrome, and the activity log is held in memory only for the length of your
        session.
      </p>

      <h2>What goes to Google&apos;s Gemini</h2>
      <p>
        At the end of an on-screen session, a short text note of what Buddy saw goes to
        Google&apos;s Gemini to decide whether you finished. It isn&apos;t stored anywhere. If you
        open the film on this page, the YouTube player loads only after you press play — nothing
        goes to YouTube before that click.
      </p>

      <h2>What Dakoro stores in Firebase</h2>
      <p>
        Dakoro keeps your account, your settings, your session goals, their results and one-line
        summaries, your routines, your activity, your awards, and your time zone. Everything is
        stored under your user ID, and only you can read it.
      </p>

      <h2>Sign-in</h2>
      <p>
        Sign in with Google, or keep going as a guest. Guests can delete their data at any time;
        signing in keeps your history across visits.
      </p>

      <h2>What we don&apos;t use</h2>
      <p>
        No analytics, no ads, no trackers, no browser extensions, and no remote fonts. The fonts on
        this page are served from the same place as the page itself.
      </p>

      <h2>Downloads</h2>
      <p>
        Chrome&apos;s on-device AI (a few gigabytes, downloaded once) and Buddy&apos;s voice model
        (about 66 MB, from Hugging Face) live in your browser. They belong to the browser, so
        deleting your Dakoro data leaves them in place.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Deleting your account removes everything Dakoro stored about you: sessions, activity,
        routines, awards, settings, and the account itself.
      </p>

      <h2>Contact</h2>
      <p>Questions about privacy: hello@devfunsho.me.</p>

      <p className="text-small text-[var(--muted)]">Last updated 28 November 2026.</p>
    </LandingPageShell>
  );
}
