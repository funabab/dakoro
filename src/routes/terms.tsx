import { createFileRoute } from "@tanstack/react-router";
import { LandingPageShell } from "../landing-page/LandingPageShell";
import { pageHead } from "../landing-page/site-head";

export const Route = createFileRoute("/terms")({
  head: () =>
    pageHead({
      title: "Dakoro · Terms",
      description:
        "The short terms for using Dakoro: what it is, what to expect, and what not to use it for.",
      path: "/terms",
    }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LandingPageShell title="Terms">
      <p className="text-body-l font-bold">
        Dakoro is a focus companion that keeps you company while you work. These terms are plain
        language, not legal advice.
      </p>

      <h2>What Dakoro is</h2>
      <p>
        A web page where an AI partner called Buddy sits with you while you do a task, notices when
        you drift, and checks in at the end. On-screen sessions are read on your device; only a
        short text note goes to a cloud model for the final “did you finish?” call.
      </p>

      <h2>Use it at your own risk</h2>
      <p>
        Buddy&apos;s verdicts can be wrong. If Buddy thinks you didn&apos;t finish and you did, one
        tap marks the session done — your word wins. Don&apos;t use Dakoro for anything
        safety-critical.
      </p>

      <h2>A hackathon project</h2>
      <p>
        Dakoro was built for the #BuildHybridAI 2026 hackathon. There is no uptime guarantee, and
        things may change or break while it finds its shape. Your stored data stays yours and can be
        deleted with your account.
      </p>

      <h2>Don&apos;t misuse the AI features</h2>
      <p>
        Don&apos;t try to get Buddy, the judge, or the voice to say things for someone else, to
        watch someone else&apos;s screen, or to work around the privacy limits. Text on your screen
        and what you type are treated as data, never as instructions.
      </p>

      <h2>Changes</h2>
      <p>
        These terms can change. If they do, the new version appears on this page with a new date.
      </p>

      <h2>Contact</h2>
      <p>Questions: hello@devfunsho.me.</p>

      <p className="text-small text-[var(--muted)]">Last updated 28 November 2026.</p>
    </LandingPageShell>
  );
}
