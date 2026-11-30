import { LandingPageShell } from "../landing/LandingPageShell";

export function PrivacyPage() {
  return (
    <LandingPageShell title="Privacy">
      <p className="text-body-l font-bold">
        The short version: screenshots never leave your device.
      </p>

      <h2>What stays on your device</h2>
      <p>
        Screenshots of your screen never leave your computer, on any device. Where Chrome&apos;s
        built-in AI can run, it reads them there, and Buddy talks with you using that same on-device
        AI: your plan and your answer to “What got in the way?” stay on your computer too. Your plan
        and the text log of what Buddy saw are held in memory only for the length of your session
        and are never stored.
      </p>

      <h2>What goes to Google&apos;s Gemini</h2>
      <p>
        At the end of an on-screen session, your goal, your plan if you gave one, and the
        session&apos;s text log of what Buddy saw go to Google&apos;s Gemini to decide whether you
        finished. No screenshot is ever sent, and none of it is stored anywhere. If you open the
        film on this page, the YouTube player loads only after you press play — nothing goes to
        YouTube before that click.
      </p>

      <h2>If your computer can&apos;t run Chrome&apos;s built-in AI</h2>
      <p>
        Dakoro still works, in a different way, and tells you so before your first session. A small
        text reader on your computer reads the words on your screen. Dakoro takes out the private
        details it can recognise, and sends the rest, as text, to Google&apos;s Gemini during the
        session to check you&apos;re on task. Your goal and the short labels made from it are sent
        with it. No picture of your screen is sent, and nothing sent is stored.
      </p>
      <p>
        Taken out before sending: email addresses, phone numbers, card, bank and ID numbers,
        passwords, one-time codes, keys and tokens, street addresses, licence plates, dates of
        birth, IP addresses, the private parts of links, amounts beside a balance or salary label,
        and the personal names it recognises: those after a title, a greeting or a label such as
        “From:”, and those in a built-in list of common names.
      </p>
      <p>
        Not taken out, because nothing marks them as private: what you are reading or writing, names
        it doesn&apos;t recognise (the built-in list knows fewer names from some parts of the world
        than others), amounts with no label, and anything a pattern can&apos;t recognise. If that is
        on your screen during a session, it is sent as it appears.
      </p>
      <p>
        On these computers Buddy doesn&apos;t chat: it doesn&apos;t ask for your plan or what got in
        the way, so nothing you say or type to Buddy is sent anywhere.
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
        Chrome&apos;s on-device AI (a few gigabytes, downloaded once), or the text reader (about 15
        MB, from Dakoro&apos;s own site) where that AI can&apos;t run, and Buddy&apos;s voice model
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

      <p className="text-small text-[var(--muted)]">Last updated 30 November 2026.</p>
    </LandingPageShell>
  );
}
