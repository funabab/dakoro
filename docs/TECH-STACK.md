# Dakoro tech stack

| | |
|---|---|
| **Status** | Agreed, 28 November 2026 |
| **Goes with** | `PRD.md` (what Dakoro does and why) |

This document lists every technology Dakoro uses, what each is for, and why it was chosen. Major versions are fixed here. Exact versions are pinned in `pnpm-lock.yaml` when the project is set up; take the latest stable release of each major version at that point. **The exception is `firebase`**, pinned exactly (see 6).

## 1. Principles behind the choices

- **No backend.** The app is static files on Firebase Hosting. The browser talks to Firebase directly. Nothing in this stack needs a server.
- **Privacy is enforced in code.** Screenshots, the activity log, the plan and the answer to "What got in the way?" never leave memory, except the activity log going to the cloud judge. Libraries that phone home (avatar APIs, analytics, error trackers) are not used.
- **On-device first.** Gemini Nano, Phonon and Chrome's on-device speech recognition run in the browser. Only the end-of-session judge runs in the cloud.
- **Stay in one family where it helps.** Routing, data fetching and forms all come from TanStack, so they share conventions.
- **Rules become types and states.** TypeScript, Zod schemas and an XState machine carry the PRD's rules, so a wrong path fails to compile, fails validation or doesn't exist.

## 2. Runtime and tooling

| Tool | Version | Use |
|---|---|---|
| Node.js | 26 (LTS) | Pinned in `.nvmrc` and `package.json` `engines` |
| pnpm | 12, pinned in `package.json` `packageManager` | Package manager. Strict about undeclared dependencies. pnpm 12 blocks dependency install scripts unless allowed: the choices live in `pnpm-workspace.yaml` `allowBuilds` (Lefthook allowed; `@firebase/util`, `protobufjs` and `re2` denied, since nothing needs them) |
| TypeScript | 7 | Strict mode everywhere, plus `noUncheckedIndexedAccess`. No `any` without a comment explaining why. Import from `src` with the `~/` alias |
| Vite | 8 | Dev server and build. Resolves the `tsconfig` path alias itself (`resolve.tsconfigPaths`), so no paths plugin |

## 3. App framework

| Technology | Version | Use and notes |
|---|---|---|
| React | 19 | UI |
| TanStack Start | 1.x, **SPA mode** | App framework, with `spa: { enabled: true }`. The build is static files plus a prerendered shell. Kept over plain TanStack Router so a server can be added later (for example, server time) without switching frameworks |
| TanStack Router | as bundled with Start | File-based, type-safe routes and loaders |

**Deploying SPA mode to Firebase Hosting.** Per TanStack's SPA mode and hosting docs:
- The build prerenders the shell into **`/_shell.html`** by default (`spa.prerender.outputPath`). The shell mask path is **`/app`** (`spa.maskPath`): it must never be a content path, because the shell entry wins the prerender path map and would swallow that page's content page (the default `/` mask makes `/` serve the empty shell).
- The landing pages **`/`**, **`/privacy`** and **`/terms`** are prerendered to content HTML (`index.html`, `privacy/index.html`, `terms/index.html`). They are listed explicitly in `pages`, with `prerender: { autoStaticPathsDiscovery: false, crawlLinks: false }` so no other route is emitted as a file.
- The root route renders the real tree only when the served document was content-prerendered: the content prerender writes `data-prerendered="true"` on `<body>` (from `!router.isShell()`), and the client's first pass reads that marker, so the decision matches the served HTML. This also covers the dev server, which serves every path as the shell. Every other document renders routes inside `<ClientOnly>`, keeping the first client render identical to the shell and avoiding React hydration error #418 (TanStack Router issue #8473, open as of November 2026). The `/app` route additionally sets `ssr: false` so its loaders never run during a prerender.
- Static hosts must serve existing files first, then rewrite every other path to the shell: **`/_shell.html`, not `/index.html`**. Firebase Hosting already serves existing files before applying rewrites, so one catch-all rewrite is enough: `{ "source": "**", "destination": "/_shell.html" }`. `cleanUrls` is on, so `/privacy` serves `privacy/index.html` with no redirect.
- `vite build` writes the static files to **`dist/client`**: the three content pages, `_shell.html`, plus `assets/`. Set `hosting.public` to `dist/client`.
- The build also writes a server bundle to `dist/server`, even in SPA mode. It isn't used and isn't deployed.
- Firebase Hosting isn't one of TanStack's documented hosts; the setup above follows their generic static-host rules.

**Starting the app (`/app`).** The owner approved this order on 29 November 2026. It replaces PRD 9.1's sign-in-at-the-end order, so nobody becomes a guest by accident and nobody signs in to a browser that can't run Dakoro. The PRD now states the same order.

1. The Prompt API check runs first and silently. Its screen appears only when the check fails: the browser doesn't support the API, or Chrome reports that this device can't run Gemini Nano.
2. Signed out: the sign-in screen. Google popup sign-in, or Continue as guest (an anonymous Firebase user). Nothing in the app creates an anonymous user without that explicit click.
3. Signed in, guest or Google: the first missing onboarding step, in order: Nano download, voice download, speech pack, Buddy setup.
4. Nothing missing: the dashboard.

`src/app/onboarding/steps.ts` owns that order: `ONBOARDING_STEP_ORDER` and the pure `resolveAppStep({ auth, promptApi, missing })`, which is exhaustively unit-tested. Change the order in one place only. `/app` is a single `ssr: false` layout with child routes for sign-in, onboarding and the dashboard. The gate redirects with `replace`, so the Back button can't bounce between two gate decisions, and a splash covers auth and the checks so the wrong screen never flashes. Any other `/app/...` URL still passes through the gate (index and splat routes keep the match unambiguous). The device checks sit behind the `OnboardingChecks` interface (`promptApi()`, `missingSteps()`); in development `?fakeChecks=all-ok|no-prompt-api|cannot-run|needs-nano` selects a deterministic fake, and the gate carries that query string through its redirects so the scenario survives the whole flow. The real implementation is `createDeviceChecks()` in `src/lib/device/` and replaces the temporary default in `src/app/onboarding/checks.ts` when the onboarding build wires it in.

**The gate and the account.** Buddy setup is account state, not a device check: the gate reads `users/{uid}` and adds `buddy-setup` to the missing list unless that record holds a valid Buddy profile (6). The ready state carries the uid its answers belong to. Auth can resolve after the checks have finished for no account, so a ready state for another uid counts as loading: the splash stays and no URL changes until the read for the current uid is done. A reload on the dashboard and a returning sign-in therefore go straight to the final screen, with no intermediate Buddy-setup redirect. When the network read fails, the persistent cache lets a returning account through (6).

## 4. UI

| Technology | Version | Use and notes |
|---|---|---|
| HeroUI | 3 | Component library. Built on React Aria Components, so accessibility comes from it |
| Tailwind CSS | 4 | Styling. Required by HeroUI v3. Theming uses CSS variables, which also cover the PRD's light, dark and system themes |
| tw-animate-css | latest | Simple CSS animations (fades, slides) for micro-interactions, without adding JavaScript. `@heroui/styles` already imports it, so `src/styles.css` needs no separate animation import |
| Fontsource Variable | 5 | Baloo 2 for display, Atkinson Hyperlegible Next for body and controls, and Caveat for accents up to three words. Three Latin WOFF2 files in `src/design-system/fonts.css` keep the fonts on the same origin and keep body text at 16px or larger with 1.6 line spacing |
| Motion (formerly Framer Motion) | latest | Scroll-driven and entrance animation: the landing page's hero scrub, pinned steps, rising headlines, Eri's stickers and bubbles, privacy facts and CTA parallax, plus Buddy's emoji stages and award celebrations in the app. Its reduced-motion support covers the PRD's "Reduce motion" setting |
| Lenis | 1 (`^1.3.29`) | Smooth wheel scrolling on the landing page only, gated on `prefers-reduced-motion: no-preference`. It drives the native scroll position, so sticky, pinned, anchor and keyboard scrolling keep working, and it pauses while the nav modal is open. Added for owner feedback round 2, item 2 (custom scroll like award sites); it earns its place there and stays off the app |
| Hugeicons | `@hugeicons/react` + `@hugeicons/core-free-icons` | Icons. The free pack has one style (Stroke Rounded); use only that style |
| DiceBear | 10: `@dicebear/core` + `@dicebear/styles` (11 was released on 25 November 2026; stay on 10 until it has settled) | Buddy's avatar, drawn in the browser. There is no official React component, so wrap it in one small `<BuddyAvatar>` component (`useMemo` on the seed and style). Never use DiceBear's HTTP API: it would send data to an outside server |

**Dakoro design system.** `src/styles.css` imports the Tailwind prelude and only HeroUI's base, theme and utilities; each route then imports the HeroUI component stylesheets it uses, in the declaration order HeroUI requires (the landing's set is in `src/landing-page/landing.css`, imported with `reference` so no second preflight or utility copy is emitted; the showcase imports the full sheet). `components.css` rides with that per-route set, so React Aria's focus, disabled and invalid state rules still apply, and no route downloads components it doesn't use. `tokens.css` sets the Plum & Peel colours in the `theme` layer for light and dark, and adds Tailwind utilities for the fonts, fluid type scale and extra colours. The CSS token pairs are checked for WCAG 2.2 AA contrast in both modes. `components.css` uses HeroUI’s BEM classes in the `components` layer. `materials.css` provides paper grain and decorative treatments. The grain is a single static PNG so the browser can tile it without running a filter.

**Corners.** Use the single-value `--radius-control-*` scale for upright controls and overlay panels so their boundaries and focus rings stay consistent. Plain Cards are structural surfaces and use the same regular radius as pressable and linked Cards. Reserve tilt and the fixed `--radius-deco-*` tokens for passive speech bubbles, stickers, frames, floating examples, marquee chips and marketing panels. Each decorative shape has at most 5px between its smallest and largest corner.

**Shadows.** Solid ink print gives the primary Button, Cards, focused inputs and overlay panels their depth. Flat secondary, tertiary, outline and ghost buttons keep the main action distinct. Use `deco-dither-shadow` with `deco-bubble`, `deco-sticker`, `deco-example-card` or `deco-marquee-chip` to mark Buddy’s voice and decorative elements. Those classes exclude interactive elements, and Button offers no dithered variant.

**Theme on first paint (PRD 9.15).** Pages have no theme toggle (owner decision, 29 November 2026): the landing and the app follow the operating system's light/dark preference, and only the app's Settings will later change it. The inline `theme-init.js` runs in the root document head of the SPA shell. It ignores and clears `heroui-theme` — the removed landing toggle's key, so an old choice can't pin a visitor — then reads `dakoro-theme` and applies the resolved `light` or `dark` class and `data-theme` before the stylesheet paints. `dakoro-theme` holds the choice Settings will write later (System, Light or Dark; System is the default); an absent or unrecognised value follows the system. After hydration, one `ThemeProvider` in `__root.tsx` keeps the same key and DOM attributes in sync and follows live `prefers-color-scheme` changes. The `/design-system` dev page keeps its own toggle so the states can be inspected; production pages never show one.

**Component showcase.** In development, `/design-system` loads a separate showcase module with the tokens, materials and interactive component states. Checking those states on one page catches drift across the app and landing page. Production builds omit the module and the route renders the not-found placeholder. `/app` itself now holds the auth shell described below.

**The app shell.** `/app` keeps the landing page's design system but uses the calmer, more compact app rhythm, with no custom cursor and no Lenis. `AppShell` has two variants. `fullscreen` gives sign-in and onboarding just the screen area, with no chrome. `main` gives the signed-in app a 60px top bar with the Dakoro mark, slots for the model-status indicator (PRD 9.10) and the offline notice (PRD 9.18), the account menu, and a 1120px content measure with at most 34rem for the focused screens. A guest sees the avatar and "Guest" with no menu, because guests have no sign-out (PRD 9.2); a Google user's menu contains Sign out. As on the landing page, `src/app/app.css` imports only the HeroUI component styles the app screens use, plus `components.css`, so no route downloads components it doesn't render. The sign-in and onboarding visuals are deliberately plain placeholders built from tokens and real HeroUI components, named `SignInScreen` and `<Step>Step`, so the approved designs replace their contents without touching the gate.

**Eri, the mascot.** Eri (short for Yoruba "Ẹ̀rí ọkàn", conscience) is Dakoro's brand face; Buddy is the user's AI partner (a DiceBear avatar), never Eri. The model sheet is the landing sticker set (`eri-*` in the landing art manifest): a low plum bean with one short right-bent tuft, dark-plum oval eyes, a small curved smile and a honey-gold anchor charm. Eri appears on the landing page and brand kit in the painterly style, used sparingly as decoration (FAQ corner, footer, Get-the-link panel).

**Landing navigation.** The logo and action controls float independently so they stay legible without covering the hero with a bar. A controlled HeroUI modal owns focus trapping, Escape, focus return and scroll locking. The menu uses a CSS clip-path reveal anchored to the trigger. Lenis pauses for the lifetime of the portal. Section links wait for the portal to detach before focusing and scrolling to the native fragment target. Reduced motion skips the reveal and pointer movement. The initial render shows the closed menu and the desktop CTA fallback without reading browser state.

**Landing page.** `/` is prerendered static HTML (see 3), assembled from the design system: Hero, Who-for, How a session goes, Privacy, FAQ, final CTA and footer, one stylesheet per section under `src/landing-page/styles/`. The primary Button is a printed object — it lifts over its ink shadow and peel-wipes on hover, squashes on press; flat variants dip instead, and reduced motion keeps colour feedback only. The illustrated cursors are ten 28px PNGs in `public/cursors`, served 1x/2x with a 3px hotspot and applied only on `(hover: hover) and (pointer: fine)`. Lenis adds smooth wheel scrolling only under `prefers-reduced-motion: no-preference`; it drives the native scroll position, so sticky, pinned, anchor and keyboard scrolling keep working, and it pauses while the nav modal is open. `styles/bands.css` gives Who-for, Privacy and the footer their own tones, with gradient melts confined to each section's own padding so no text ever sits mid-melt.

**How a session goes.** Desktop pins a 900svh track and maps scroll progress onto three live product scenes (real HeroUI components) with eased dwell plateaus, so every state stays readable at a normal scroll speed. Phones, tablets and reduced motion stack the three steps and play each scene once, resting on the moment the copy describes. Both layouts are prerendered together and CSS alone chooses one, so hydration never changes the page height; the section's CLS contribution is zero (the Steps layout was verified on the production build at 1440 and 390).

**No remote assets: landing scope.** The ban in 13 covers anything that phones home (avatar APIs, analytics, remote fonts). On the public landing page a click-to-load YouTube embed is allowed: no request of any kind goes to YouTube before the visitor clicks play (facade pattern — the iframe mounts only when the dialog opens), and the privacy page says so honestly. Fonts and art stay self-hosted everywhere; the rule is unchanged for the app itself.

**Emoji pack.** No system-rendered emoji anywhere in `src/` (a unit test fails on any raw emoji character): every emoji is a self-hosted file rendered by the reusable `<Emoji name="…">` component in `src/design-system/Emoji.tsx`. Animated versions come from Google's Noto Animated Emoji (https://googlefonts.github.io/noto-emoji-animation/, CC BY 4.0); the static reduced-motion fallback and no-animation source is Noto Emoji (https://github.com/googlefonts/noto-emoji, Apache 2.0 for the image resources). Only the emoji in use are vendored, under `public/emoji/` as `<name>.webp` (animated, 64px — about 2x the 24px display size, every other frame kept) plus `<name>.svg` (static vector fallback). `<Emoji>` shows the animation by default, the static SVG under `prefers-reduced-motion`, and always sets explicit `width`/`height`; it takes an optional `label` for an accessible name and renders `aria-hidden` otherwise. To add one: download the codepoint's `512.webp` from `https://fonts.gstatic.com/s/e/notoemoji/latest/<codepoint>/512.webp` and its SVG from the `2D/svg/` directory of the Noto Emoji repo, shrink the animation to 64px, save both as `public/emoji/<name>.*`, and add the name to the map in `Emoji.tsx`. Attribution for the future credits page: "Animated emoji: Noto Animated Emoji by Google, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), source https://googlefonts.github.io/noto-emoji-animation/. Static emoji: Noto Emoji by Google, licensed under the Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0), source https://github.com/googlefonts/noto-emoji."

## 5. State, data and validation

| Technology | Version | Use and notes |
|---|---|---|
| XState | 5 | **The session lifecycle** (see 5.1): setup, intro, sharing, watching, nudge states, end prompts, Extend or Continue, the reminder and Interrupted timers, and the heartbeat. Every rule in PRD 9.4 to 9.7 maps to a state or a transition. The machine is tested without a browser |
| TanStack Query | 5 | Firestore reads and writes for the dashboard, activity, routines, awards and settings: caching, loading states and integration with Router loaders |
| Firestore live listeners | (Firebase SDK) | Only where live updates are needed, such as the "A session is in progress" check |
| TanStack Form | latest | Forms: routine creation and editing, settings, session setup |
| Zod | 4 | One schema per Firestore document type, form, model output (frame readings, judge verdicts) and the environment configuration. Validate every model response before use |

### 5.1 The session machine

The machine lives in `src/app/session/machine/`. `createSessionMachine(deps)` returns a `setup({ types, actions, guards, actors, delays }).createMachine(...)`; the developer config and the user's settings are the actor's input. `DEFAULT_SESSION_CONFIG` mirrors Appendix A, `sessionConfigFromEnv` maps the `VITE_*` values, and a test keeps the two in step. No timing is written inside a state.

```mermaid
stateDiagram-v2
  state "Setup" as Setup
  state "Intro (max 3 turns)" as Intro
  state "Share screen" as Sharing
  state "Claim the session" as Claim
  state "Watching (on-screen)" as Watching
  state "Offline timer" as Offline
  state "End flow" as Ending
  state "Finish the last read" as Settle
  state "Judge (on-screen)" as Judging
  state "End prompt" as Awaiting
  state "Congratulating" as Congratulating
  state "Encouraging" as Encouraging
  state "Model issue" as Issue
  state "Re-share" as Resharing
  state "Save record" as Saving
  state "Finished" as Finished

  [*] --> Setup
  Setup --> Intro: START / JOIN_ROUTINE
  Setup --> Setup: offline or another session (notice, retry)
  Intro --> Sharing: on-screen
  Intro --> Claim: offline
  Sharing --> Sharing: window, tab or cancel (explain; End offered)
  Sharing --> Finished: End (cancelled, no record)
  Sharing --> Claim: whole screen
  Claim --> Watching: on-screen
  Claim --> Offline: offline
  Claim --> Setup: slot lost, claim rejected or timed out (in progress, no record)
  Watching --> Watching: frames / idle / nudges
  Watching --> Issue: model lost
  Issue --> Watching: reload ok
  Issue --> Saving: reload failed or timed out (technical issue)
  Watching --> Ending: time up / End / share stopped
  Offline --> Ending: time up / End
  Ending --> Settle
  Settle --> Judging: on-screen
  Settle --> Awaiting: offline "Did you finish?"
  Judging --> Awaiting: unclear / not done / failed / timed out
  Judging --> Congratulating: done (Buddy detected)
  Awaiting --> Awaiting: next question (reminder + 1 min → Interrupted)
  Awaiting --> Encouraging: not done, what got in the way
  Encouraging --> Awaiting: encouragement or fallback, then Extend or End
  Awaiting --> Congratulating: Yes (user confirmed)
  Awaiting --> Watching: Extend (the share is kept)
  Awaiting --> Resharing: Continue, or Extend after the share stopped
  Awaiting --> Offline: Continue (offline)
  Awaiting --> Saving: End / reminder + 1 min (Interrupted)
  Resharing --> Resharing: window, tab or cancel (explain; End offered)
  Resharing --> Watching: whole screen
  Resharing --> Saving: End (Not completed)
  Congratulating --> Saving: reply or fallback line
  Saving --> Finished
```

**Side effects are injected.** `SessionDeps` holds the monotonic clock (`performance.now`), session id, Firestore start/heartbeat/finish, the judge, Buddy's reply, key-name preparation, voice, notifications, the screen watcher, model load/reload and the PiP window. `assign` stays pure; effects run in actions, `enqueueActions` or invoked actors. The screen watcher owns capture, change detection and every Nano reading; it must check the model is present and fully ready before each `ONLY_ON_DEVICE` call, never send frames when it is not, and reports `FRAME_READ` or `MODEL_LOST`. It runs as an invoked `fromCallback` in the `screen` parallel region, so stopping the machine (a tab unmount) runs its cleanup and calls `unwatch`. `watch(send, setup)` receives `{ goal, keyNames }` from the machine's own context at the moment watching starts, so a missed UI mirror can never make it read frames against a stale or empty goal; setup cannot change while watching, so a value captured then is enough. The machine never sees an image. The same dependency object is replaced with fakes in Vitest. A PiP window that finishes opening after the machine stopped does not send to it.

**Timers.** XState delays drive the workout timer, idle and idle repeats, the heartbeat, the end-prompt reminder/interrupt, the judge timeout and the shared call timeout; tests use `SimulatedClock`. Elapsed session time is monotonic, so changing the computer clock cannot stretch it. Firestore stamps recorded times with `serverTimestamp()`.

**Nothing waits forever.** Every awaited injected call has a timeout or an escape, and `End` is accepted in every session state. `judgeTimeoutSeconds` (default 30) makes a hung judge unclear; `callTimeoutSeconds` (default 30) bounds the start claim, the last screen read, the save, the model reload and Buddy's reply. The three reply states fall back to `FALLBACK_REPLIES` in `messages.ts`, so a completed session is still saved and an encouragement still reaches the next step. A shape test walks the machine definition and flags a non-final state or awaited actor with no obvious way out; it is a tripwire (any own non-done event counts as an escape, so `RETRY_SAVE` alone keeps `saving` passing), not a proof.

**A save that cannot succeed.** `saving` stops refreshing the record after a non-retryable Firestore error (`permission-denied`, `invalid-argument`) or `saveMaxAttempts` failed attempts (default 5, `VITE_SAVE_MAX_ATTEMPTS`). The attempt count, the error and the give-up stay in context for the session view, which still offers Retry; the heartbeat stops, so after `heartbeatTimeoutSeconds` the stale rule marks the record Interrupted and frees the one-session slot. Trade-off: a manual Retry can still race the stale rule (the persistence adapter decides who wins), and when the stale rule settles the record the reason for the save failure is not stored, because it only lived in the tab. A save that is merely slow keeps beating until it lands.

**The last screen read.** When the end flow starts, the watcher stops scheduling and the machine waits in `settle` for a read already running (PRD 9.7). The watcher contract: `settle()` resolves only after the in-flight frame has been delivered as `FRAME_READ` and no later frame will arrive; `unwatch()` stops delivery at once, so the machine calls it only after `settle()` has resolved. Any last `FRAME_READ` is added to the log without a nudge, and only then does the judge run; `judging` is the thinking state. The fake watcher enforces the same contract. An Extend restarts the watcher on the same share; a Continue asks for a new whole-screen share.

**Decisions where the PRD leaves room.**
- The timed session starts when the whole-screen share is accepted (on-screen) or after the intro (offline); setup and intro are not counted. `End` on the first Share screen cancels without a record, because the user is backing out before a session starts.
- Extend accepts any whole minute from 1, although setup's manual input starts at 5: PRD 9.7's acceptance extends a session by 2 minutes. The picker still shows the duration steps and the manual input takes the smaller value.
- Emoji stages: calm with no off-task streak, curious at one off-task frame, thinking from two, talking while a nudge is visible. Relaxed stays calm. Idle uses the same idle setting as its nudge and clears on a changed frame.
- The end-prompt reminder applies to every prompt and restarts with each new question. The judge has a `judgeTimeoutSeconds` (default 30); a failed, invalid or timed-out answer is unclear and asks the user, so a hung cloud call cannot hold the session. Settings are snapshotted at setup, so changes during the intro or session never affect it.
- The Firestore transaction that claims the one-session slot runs in the persistence adapter; the machine awaits it as `startSession`, checks the slot again at the real start (not only when Start is pressed), and treats a lost, rejected or timed-out claim as "A session is in progress" with no identity, record or heartbeat. A late write from a timed-out claim has no heartbeat, so the stale-record rule frees it. The routine occurrence maths (join window, missed), the real screen watcher, the PiP window and awards stay outside the machine; it takes `anotherSessionActive` and a routine's saved setup as input/events.

**What is stored.** `toSessionRecord` writes the setup, outcome, verdict, summary, who confirmed completion, extensions, nudge counts, `planGiven`, the routine occurrence and a technical issue. It never writes the activity log, the plan, the answer to "What got in the way?", or screenshots. The log lives in context for the session only and is passed to the judge as data.


## 6. Firebase

| Service | Use and notes |
|---|---|
| Firebase JS SDK | **Exactly 13.4.0**, with no `^` or `~` in `package.json`. Hybrid on-device inference relies on internal SDK code (see 7.1) that may change between releases. Before any upgrade, re-run the privacy check and the model evaluation (11) |
| Authentication | Google sign-in (popup) and anonymous guests. Upgrading a guest links the Google credential to the anonymous user. Signing in to an account that already has data deletes the guest's data (PRD 9.2). **Delete the guest's Firestore records while still signed in as the guest, before switching accounts**; afterwards the security rules would block the delete |
| Cloud Firestore | All stored records. Security rules limit each user to their own records by user ID. **Claim the one-active-session slot in a transaction**, so two tabs starting at the same moment can't both win. **Every stored time is `serverTimestamp()`, and the rules require it to equal `request.time`** (8.1). The Firestore SDK loads on the first signed-in read or write, so the sign-in screen only downloads Authentication |
| Firebase AI Logic | Every model call (see 7). `InferenceMode.ONLY_ON_DEVICE` for Gemini Nano, `InferenceMode.ONLY_IN_CLOUD` for the judge |
| App Check | reCAPTCHA Enterprise token on every **cloud** AI Logic call. On-device calls never carry a token: the SDK adds App Check and sign-in headers only on the cloud path. The provider is reCAPTCHA Enterprise or v3 (`VITE_APPCHECK_PROVIDER`), and `VITE_APPCHECK_DEBUG` prints a debug token for local testing. Use **one Firebase app instance** for everything (`src/lib/firebase.ts`, created lazily in the browser, never during prerendering): the judge needs Authentication on the same app, because the SDK attaches the user's sign-in token to cloud calls only from that app, and per-user rate limits depend on it. **The App Check and AI Logic SDKs load on the first cloud call**, not at app start, so signing in and onboarding never download them |
| AI Logic rate limits | Per-user cap on calls to the cloud model |
| Hosting | Static SPA files. A preview channel for each pull request, production from `main` |
| Emulator Suite | Local Auth and Firestore for development (`VITE_USE_EMULATORS=true`) and the security-rules tests. Needs Java 21 or later |
| firebase-tools | CLI for emulators and deploys |

**First sign-in record.** `users/{uid}` is created once, in a transaction only if it is missing, on the first sign-in whether guest or Google: `timeZone` from `Intl.DateTimeFormat().resolvedOptions().timeZone` (falling back to UTC) and `createdAt` as `serverTimestamp()`. The rules accept only those two fields on create, require a non-empty zone, and require `createdAt == request.time`. The owner may later update the record but never its creation time. The general `users/{uid}/...` rule now requires at least one path segment, because a bare recursive wildcard also matched the record itself and would have bypassed the stricter checks. Time zone changes and the change interval remain later work (PRD 9.15).

**Reading the account offline (PRD 9.18).** The app initialises Firestore with `persistentLocalCache` and `persistentMultipleTabManager`, so the cache survives a reload and every tab shares it. When the network read of `users/{uid}` fails, `readUserRecord` falls back to `getDocFromCache`: a returning account still reaches the dashboard offline. A read with no cached copy either (a first-time user, or cleared site data) still rejects, and the gate shows its retryable error. The account record is the only read the gate needs, so this covers the whole startup path.

**The Buddy profile on the account.** `users/{uid}.buddy` holds the name Buddy calls the user by (`userName`, at most 40 characters) and Buddy's look (`avatar { style, seed }`, at most 64 characters each). Buddy itself is always called Buddy (PRD 9.1). The `buddy` map is closed to those keys, rejects text that is only whitespace, and enforces the caps. The Zod schemas `userRecordSchema` and `buddyProfileSchema` use the same limits and trim before checking. `readUserRecord` parses `buddy` on its own, so a profile that fails validation only drops the profile and the user sees Buddy setup again; it never turns the whole account record into an error.

**Environments.** Two environments, `development` and `production`. Locally, the config lives in `.env.local`. For deploys, each GitHub environment of the same name holds its own `VITE_*` Firebase config as secrets. For now both point at the same Firebase project (`trydakoro`) and the same Hosting site. Once the first version works, `trydakoro` becomes production and a separate development project is created. Switching is then a config change only: new secrets in the `development` environment, a new deploy key, and a new `.firebaserc` alias.

## 7. On-device AI and browser APIs

| Capability | How | Notes |
|---|---|---|
| Reading screenshots, Key names, Buddy's replies | Gemini Nano through Firebase AI Logic, `ONLY_ON_DEVICE` | Never called through Chrome's Prompt API directly. The on-device model is fixed; it can't be configured. Rules in 7.1 |
| The judge | Cloud model through Firebase AI Logic, `ONLY_IN_CLOUD` | **The model is a developer setting** (`VITE_JUDGE_MODEL`), default `gemini-3.5-flash-lite` (Gemini 3.5 Flash-Lite). AI Logic's own default is `gemini-2.0-flash-lite`, so always pass the configured model explicitly. With a hybrid `mode` set, the SDK ignores top-level `model` and `generationConfig`: put them in `inCloudParams` |
| Buddy's voice | `phonon-tts` (Phonon 31M English, Apache 2.0, about 66 MB from Hugging Face) | Runs in its own Web Worker on the CPU; WebGPU is optional. Single-thread build, so no cross-origin isolation headers. The "Model unloading" setting unloads it through the SDK's own method |
| Voice input | Web Speech API, on-device mode | Chrome's speech pack, installed during onboarding. Never fall back to server recognition |
| Screen sharing | Screen Capture API (`getDisplayMedia`) | Check that the shared surface is the whole screen (`displaySurface: "monitor"`) and stop any other share |
| Buddy window | Document Picture-in-Picture API | React content rendered into the picture-in-picture window through a portal. `requestWindow()` needs a recent user interaction, which may have expired by the time Chrome's screen picker closes. Try to open it automatically; if that fails, fail quietly and rely on the "Open Buddy window" button (PRD 9.5, 9.6) |
| Nudges and reminders | Notifications API | Sent by the open tab |
| Screen-change detection | Our own code: `OffscreenCanvas` at the change-check interval | Every change-check interval, compare a small, downscaled frame with the last one. Send a frame to Nano only when at least the change threshold changed, or the still-screen interval passed. No library. A dedicated Worker posts the change-check ticks, so Chrome's hidden-tab throttling cannot stretch the schedule; the 160px draw and compare stay on the main thread (7.3) |
| Session timers | A Web Worker | Chrome throttles timers in background tabs, and the session tab is in the background for hours. Drive the heartbeat, the end-prompt reminder and Interrupted timers and the still-screen interval from the Worker, and prove with a test (11) that they stay on time in a background tab |
| Calming music | `HTMLAudioElement` | Bundled royalty-free tracks on a loop (provided by the project owner) |

Browser support is desktop Chrome only. **The minimum tested version is Chrome 158.** Chrome updates itself, so re-run the privacy check and the model evaluation (11) when a new stable Chrome ships. Every API above is feature-detected.

**When on-device models load.** Model loading must not start until auth has resolved and the user is signed in, guest or Google. The account's settings, including the model loading setting, then apply from the start; loading before sign-in would run with the wrong defaults and force the reload PRD 9.2 describes. With the new order nothing loads before sign-in, so a first sign-in needs no reload. A guest who later signs in to an existing account still reloads, because that account's settings replace the guest defaults. The dashboard's model-status indicator gets its place from `AppShell`'s `modelStatus` slot (PRD 9.10).

### 7.1 Rules for Gemini Nano through AI Logic

These come from reading the SDK's own code (13.4.0) and from tests. They are why `firebase` is pinned exactly.

- **Only `InferenceMode.ONLY_ON_DEVICE` for on-device calls. `PREFER_ON_DEVICE` and `PREFER_IN_CLOUD` must never appear in the codebase**, and CI fails if they do (10). In `PREFER_ON_DEVICE` mode the SDK silently sends the request, screenshot included, to the cloud model when the on-device model isn't exactly "available", when the prompt is empty, or when the image isn't JPEG or PNG. In `ONLY_ON_DEVICE` mode it has no cloud route at all: it runs on the device or throws. That mode is the privacy guarantee.
- **Check availability before every call**: refuse unless `'LanguageModel' in window` and `await LanguageModel.availability(createOptions) === 'available'`, exactly. This protects the experience, not privacy: on "downloadable" or "downloading", a call would start or wait for a multi-gigabyte download in the middle of a session.
- **Images** go as JPEG or PNG, base64 in `inlineData`.
- **Inputs:** create the model with text and image inputs (`onDeviceParams.createOptions.expectedInputs`).
- **Configuration goes in `onDeviceParams`.** `generationConfig` is ignored on the device. Output schemas go in `onDeviceParams.promptOptions.responseConstraint`, and system text in `onDeviceParams.createOptions.initialPrompts`.
- **One model instance per output schema**, because the schema is fixed when the model is created.
- **One call at a time per model, through a single queue.** Each call creates a new on-device session and destroys the previous one, so a second call kills the first mid-answer. Drop stale requests before they start: for example, prepare key names only once the user stops typing.
- **Calls can't be cancelled.** The cancel signal only reaches cloud requests, so a call that has started runs to the end (about 5 seconds for a frame, and longer on a busy machine). When the end flow starts, stop sending frames; Buddy's end message waits for the call already running (PRD 9.7).
- **`countTokens()` isn't available on the device.**
- **Loading:** `initializeDeviceModel()` alone doesn't load the model into memory (see 14). Follow it with a tiny warm-up prompt, through the same queue. Both the initialize call and the warm-up sit behind the availability gate: initializing a `downloadable` or `downloading` model would start or wait for a download. Chrome can unload Nano on its own, and the SDK has no unload method, so warm it up again when the user opens session setup (PRD 9.10).
- **Prompts work on any site** (PRD principle 6): no app-, site- or brand-specific wording, examples or tuning, and no hand-kept lists of names. A test enforces it (11).
- **Onboarding is the one direct Prompt API use.** `src/lib/device/prompt-api.ts` calls `LanguageModel.availability()` and, for the download, `LanguageModel.create({ monitor, signal })`. It never prompts the model. Every inference call still goes through AI Logic in `ONLY_ON_DEVICE` (above), and the download passes the same `NANO_CREATE_OPTIONS` the real calls must use.

### 7.2 Onboarding device checks

The checks behind PRD 9.1 live in `src/lib/device` and are exposed as `createDeviceChecks()` (`promptApi()` and `missingSteps()`). `missingSteps()` runs on every app open and returns only the steps that have gone missing. It never returns `buddy-setup`: the avatar and the name Buddy calls the user by are account data, so the caller decides whether that optional step appears. `PromptApiStatus` answers "can this device run Nano"; `ok` does not mean the model is downloaded, which is the separate `nano-download` step `missingSteps()` reports.

| Check | How, and why |
|---|---|
| Prompt API | `'LanguageModel' in window`, then `LanguageModel.availability(NANO_CREATE_OPTIONS)` with the same text and image, English options every Nano call uses (7.1). `unavailable` becomes `cannot-run`; Chrome exposes no reason for it, so the UI gets an empty list. A rejected call names a message, which the check keeps. `missingSteps()` makes one `availability()` read and derives both the status and whether `nano-download` is needed from it, so the two can't disagree. |
| Nano download | `LanguageModel.create({ ...NANO_CREATE_OPTIONS, monitor, signal })` from the click, reading `downloadprogress`'s `loaded` (0–1). The session is destroyed after the download. Firebase's `initializeDeviceModel()` also reports progress, but it hides the availability status and the session it creates, so it can't supply the `cannot-run` case or clean up; the direct API is used for availability and download only. |
| Reload mid-download | Chrome owns the download, and its docs require user activation for `create()` when `availability()` is `downloadable` **or** `downloading`. A reload therefore cannot re-attach a monitor on its own: the screen shows the Nano step with a "Continue download" button, and its click calls `downloadNano()` for either state. Abort is not documented: Chrome may keep downloading, and neither the docs nor the spec say whether `downloadprogress` events stop. Our listener ignores events once the signal aborts, which is all we guarantee. |
| Voice model | `phonon-tts` caches its files in the Cache API (`phonon-tts-v1`, its exact `CACHE_NAME`; a test asserts it against the installed package). Readiness is a cache read of the pinned default checkpoint's `config.json`, `tokenizer.json`, weights and default voice; it never loads or downloads. The Hub's cached answer is used when present; the fallback over the cached URLs requires the default voice `load()` preloads, and says not ready when the repo's default may be a named voice (it cannot tell without the Hub's file list). The download uses `PhononTTS.load({ lang: 'en', threads: 1, device: 'cpu' })` (the single-thread build) and disposes the worker after caching. The SDK has no abort signal, so abort rejects at once and frees a late worker, but its fetch may continue. The package saves the bytes from the page with a fire-and-forget write that hides quota errors, so `load()` resolving is not proof the cache has them: the download then polls readiness every 250 ms for up to 15 s and rejects with a "couldn't be saved" error if the write never lands. With no Cache API, or one that blocks every read (`keys()` throws), the download rejects before it starts, with its own message, because the bytes could never be kept. |
| Speech pack | `SpeechRecognition.available()` with `{ langs: ['en-US'], processLocally: true }` probes `quality: 'dictation'` and `quality: 'command'`. `dictation` is MDN's level for continuous, free-form speech from one speaker, which is what Buddy listens to; `command`, the spec's default, is for short fixed phrases. A pack that is already `available` wins, in that order, because voice input already works; only when none is available does the first `downloadable`/`downloading` pack become the step's job, so a downloadable dictation pack cannot bring the step back for a user whose command pack is ready (PRD 9.1 shows only a step whose state went missing). The check returns the quality it settled on, and `install()` and the recognition session must use that same quality: Chrome 158 on macOS reports the dictation pack as `unavailable` while command is `downloadable` (14), so dictation cannot be required. `install()` probes and settles a quality itself when none has been checked on that adapter, so a screen may install straight from its click (Chrome's transient activation covers one `available()` await); the adapter exposes the settled quality for the recognition session. Chrome exposes `recognition.quality` on the instance; the spec's `SpeechRecognition` attributes do not include it, so set it only where it exists. Recognition must always set `processLocally = true` and never fall back to the server. `unavailable` for both qualities means unsupported, so the step is skipped and voice input stays off; it is not retried silently (a "Check again" action starts a fresh check). Chrome hides an installed pack until this site has called `install()`, so a first visit can show the step for an already installed pack; that `install()` then returns quickly. |
| Fakes | `src/lib/device/fakes.ts` exposes all adapters and the combined checks, with scenarios for unsupported, cannot-run, needs download, slow downloads, a stall at 0 then a jump, and an error mid-download. Screens and Playwright use them instead of the device APIs. |

### 7.3 Session adapters

`src/lib/session/` holds the real implementations of the session machine's injected `SessionDeps` (5.1). `createSessionDeps()` returns an object that is both a `SessionDeps` and the small surface the session screen needs: `share.request()` for the Share click, `setup.setGoal`/`setKeyNames` as a mirror of the setup for the view (the watcher receives the machine's own goal and key names when `watch` starts), `clock`, the adapters it built, and `dispose()`. The watcher is browser-only.

- **Screen capture.** `requestShare()` calls `getDisplayMedia` with `displaySurface: "monitor"` inside `video`, and the top-level `monitorTypeSurfaces: "include"`, `surfaceSwitching: "exclude"`, `selfBrowserSurface: "exclude"` and `preferCurrentTab: false` (the DOM type omits the last four), then checks Chrome's actual `displaySurface`. A window, tab or missing surface stops every track and returns `wrong-surface`; Chrome calls a tab `"browser"`, which the adapter maps to `tab`, and any other non-monitor surface to `window`. A cancelled picker returns `cancelled`. Chrome's Stop sharing is caught with the track's `ended` event and a `readyState` check. The UI calls `share.request()` straight from its click; the adapter sends `SHARE_STARTED` with the mapped surface (including a wrong one, so the machine can explain it) or `SHARE_CANCELLED`, and the machine's own `SHARE_STOPPED` event comes from the adapter's `onShareStopped` listener. `SessionDeps` has no share method, so this seam lives outside it rather than changing the machine contract.
- **Change detection.** A dedicated Worker posts the change-check ticks, so Chrome's intensive throttling cannot cut them to one a minute in hidden tabs; the 160px draw and compare stay on the main thread. Every `VITE_CHANGE_CHECK_INTERVAL_MS` the watcher draws a 160px-wide frame and compares pixels, ignoring channel differences up to 12 to survive JPEG and cursor noise. A change at or above `VITE_CHANGE_THRESHOLD_PERCENT`, or the first frame, is read; so is an unchanged screen once `VITE_STILL_FRAME_INTERVAL_SECONDS` has passed. The frame Nano sees is downscaled to a 1024px long side and JPEG quality 0.7: enough for lesson and document text, small enough for Nano's input budget. The read frame and the change frame each keep one canvas, resized only when the source size changes, so full-resolution pixels are never kept. The `<video>` that decodes the shared track stays detached from the document: a detached video keeps decoding a MediaStream in a hidden tab, verified in Chrome 158 with a canvas capture stream and a switched-away tab (`readyState` 4, `currentTime` and pixels still advancing), so no element is added to the session page.
- **Nano.** `createNanoClient()` uses Firebase AI Logic in `ONLY_ON_DEVICE` for every call, one model instance per output schema, and one queue for all calls because AI Logic creates and destroys a session per call. It checks `LanguageModel.availability(NANO_CREATE_OPTIONS) === "available"` immediately before each call, including `initializeDeviceModel()` and the warm-up: a model that is only `downloadable` or `downloading` is never initialized, so a session cannot start a download onboarding never agreed to (PRD 9.10). `ensureLoaded()` runs `initializeDeviceModel()` once and sends the tiny warm-up prompt through the queue on every call, so each setup entry warms a model Chrome may have unloaded; `reload()` repeats the initialize too and reports success or failure, and returns false without initializing when the model is not available. Frame and key-name replies use `onDeviceParams.promptOptions.responseConstraint` and are checked with Zod; an invalid frame answer is `unsure`, never a nudge. A failed call re-checks availability: if the model is no longer `available`, the failure becomes a model-loss error (whatever message the SDK used), the watcher reports `MODEL_LOST` and pauses capture until the machine's reload path calls `resume()`. A failure while the model is still available stays an ordinary error and becomes `unsure`.
- **Key names.** Preparation waits 600ms after the goal changes, and a newer goal cancels the older answer, so typing does not queue model calls. The result is cleaned (trim, de-duplicate, at most five labels of 40 characters) and reported as `KEY_NAMES_PREPARED` with the goal it belongs to. `SessionDeps.keyNames.prepare` is `void`, so `createSessionDeps({ onEvent })` is the seam that carries this event back to the actor.
- **Judge.** The judge uses the configured `VITE_JUDGE_MODEL` through `ONLY_IN_CLOUD`; `getJudgeModel()` supplies App Check and the signed-in user's token from the single Firebase app. The whole log, goal, key names and plan are escaped and placed in one `<session-data>` block. A failed, malformed or invalid answer returns `{ verdict: "unclear", ... }`; the machine's judge timeout still bounds a hung call.
- **The Buddy window.** `createPipManager()` calls `documentPictureInPicture.requestWindow()` with an always-on-top 360×480 window and `disallowReturnToOpener`. It copies the opener's `<style>` and stylesheet links plus the `<html>`/`<body>` theme classes, then renders a React root into the PiP document; a `pagehide` listener unmounts it and reports the close, so the manager can reopen the same content. A missing API or an expired gesture resolves `false` (never throws), leaving the "Open Buddy window" button as the fallback. The manager's `onClose` is wired to `ATTENTION_CHANGED { pipOpen: false }`; the machine sends `pipOpen: true` when `open()` resolves.
- **Notifications.** `createSessionNotifications()` sends one `new Notification` from the open tab for a nudge, time-up or end-prompt reminder, with `requireInteraction: true` and one tag per kind so a repeat replaces the earlier notification. A click focuses the session and closes it. It never requests permission on its own: `permission()` is read on each dashboard visit and `requestPermission()` runs from a button. A denied or missing permission quietly turns notifications off; the adapter never throws into the machine. Notifications are optional and never required (owner decision).
- **Trusted time.** `createTrustedClock()` sends three `HEAD` requests to `/?t=<now>` with `cache: "no-store"`, reads Hosting's `Date`, and takes the median of `server - request midpoint`; a failed sync keeps the last good offset. `now()` is for display and for deciding staleness only. Every stored time is `serverTimestamp()` and the rules require it to equal `request.time`.
- **Session records.** `createSessionPersistence()` wraps a `SessionRecordStore`: `start` claims `users/{uid}/sessionState/current` and creates `users/{uid}/sessions/{id}` in one transaction; `heartbeat` refreshes both; `finish` writes the outcome, the verdict and summary, the extension lengths and the nudge counts, then deletes the slot; `settleStale` marks an active record Interrupted once its heartbeat is older than the timeout. The rules close both key sets, require the start/heartbeat/end times and the slot heartbeat to equal `request.time`, take a slot over only when its heartbeat is stale, and reject the activity log, the plan, the "What got in the way?" answer and screenshots. `firestore.rules` repeats the timeout as `heartbeatTimeoutMs()`; a unit test keeps it equal to `VITE_HEARTBEAT_TIMEOUT_SECONDS` and the machine default.
- **Buddy's voice.** `createSessionVoice()` loads Phonon on demand with `VOICE_LOAD_OPTIONS` (single-thread CPU), pre-synthesises the fixed nudge lines before sharing, and plays one line at a time through an `AudioContext`. A line already playing is not restarted, so a repeated nudge is never spoken twice; `unload()` stops playback, disposes the worker and closes the context. A failed load or synthesis is quiet: a nudge never fails a session.
- **Voice input.** `createSpeechSession()` uses Chrome's `SpeechRecognition` with `processLocally = true`, `lang: "en-US"` and the quality onboarding settled on; there is no server fallback. The UI gets only listening and level events plus one final transcript: interim words are dropped. Chrome's `end` finishes the turn, `limitSeconds` (30) stops it, and `cancel()` aborts and discards a result that already arrived. Chrome exposes no amplitude API, so the level is 1 while speech is detected and 0 otherwise (or the experimental `audiolevel` event when present).
- **Wiring.** `createSessionDeps()` builds the trusted clock, the PiP manager, notifications, the Phonon voice and the speech session unless the caller supplies its own, and exposes them on `SessionEnvironment` as `clock`, `pip`, `notifications`, `voice` and `speech`. A PiP close becomes `ATTENTION_CHANGED { pipOpen: false }` through the same `onEvent` seam as key names and share-stop; `dispose()` unloads the voice, closes the window and its notifications and cancels speech. `src/lib/session/fakes.ts` provides fakes for every adapter and a full fake environment that can drive the machine in UI development and Playwright. The fakes follow the real adapters' rules: a paused capture keeps its callback, a share can be cancelled or come from the wrong surface, Nano can be unavailable or fail a reload, and frames stop arriving after model loss. `src/lib/session/parity.test.ts` runs the same scripts against the real adapters with stubbed browser APIs and against the fakes, like the device parity suite (7.2).


## 8. Dates and routines

| Technology | Use and notes |
|---|---|
| rrule | Routine schedules stored as calendar-standard repeat rules (RFC 5545). Also used to work out occurrences, missed occurrences and the next start time. Because ICS uses the same standard, the calendar file and Dakoro's occurrences can't disagree |
| ics | Writes the downloadable ICS file, with a reminder at the start time |
| date-fns | Date arithmetic and formatting |
| `@date-fns/tz` | Converts trusted server time into the user's recorded IANA time zone, including daylight saving time (8.1) |

The Google Calendar "add event" link is built by hand from the routine's details. No library is needed.

### 8.1 Trusted time (temporary workaround)

The device's clock is never trusted (PRD 10). The proper design is server-side time in Cloud Functions or App Hosting, which the Spark plan can't run. Until the project can move to the Blaze plan, use these, and replace them with server-side time when it does.

- **Recorded times come from Firestore's servers.** Every stored time (session start and end, completions, extensions, joins, skips, time zone changes) is written as `serverTimestamp()`, never as a client `Date`. The security rules reject any write whose time field isn't exactly `request.time`, for example `request.resource.data.startedAt == request.time`. The one-session slot at `users/{uid}/sessionState/current` follows the same rule: claiming it, every heartbeat and finishing all write `heartbeatAt` as a server timestamp, and only a slot whose stored heartbeat is already stale may be taken over by another session (TECH-STACK 7.3). Streaks and awards are worked out only from these times.
- **The current time comes from Hosting's `Date` header.** Fetch it with `` fetch(`/?t=${Date.now()}`, { method: "HEAD", cache: "no-store" }) ``. The changing query and `no-store` stop the browser replaying a cached response with an old `Date`; Hosting's CDN puts the current time on every response, cached or not. Keep the offset `serverNow - Date.now()`, corrected by half the request's round-trip time, and get "now" as `Date.now() + offset`. Re-sync when the app opens, when the tab regains focus, when the browser comes back online, and after the computer wakes. Precision is one second.
- **Elapsed time in a session uses `performance.now()`,** which doesn't follow the computer's clock, so changing the clock can't stretch or shrink a session. The Worker-driven session timers (7) use it too.
- **The time zone** is stored as an IANA name (`Intl.DateTimeFormat().resolvedOptions().timeZone`) on the user's record at their first sign-in. The rules allow a change only when at least the time zone change interval has passed since the last change, measured with `request.time`. A change applies from the next day in that zone.
- **Where to change the interval:** the rules can't read environment variables, so the limit is written as a named constant near the top of `firestore.rules` (`timeZoneChangeDays()`), with a comment pointing here. The app reads the same number from `VITE_TIME_ZONE_CHANGE_DAYS` to show when the next change is allowed. **To change the interval, change both and push: the deploy job redeploys the rules.** A unit test fails if the rules constant and the setting's default disagree.
- **Offline:** without a successful time sync, every action that records a time is unavailable and the offline notice shows (PRD 9.18). Don't rely on Firestore's offline write queue for these records.

## 9. Configuration (developer settings)

- Developer settings are Vite environment variables (`VITE_*`), set per environment in env files.
- One Zod schema (`src/config/env.ts`) validates them all at build time (`vite.config.ts`) and again at app start (`src/config/runtime.ts`). App code reads settings only from `runtime.ts`, never from `import.meta.env`. A missing or invalid value fails the build: a wrong timing must never quietly ship.
- Defaults live in the schema, matching PRD Appendix A.

| Variable | Default | PRD setting |
|---|---|---|
| `VITE_JUDGE_MODEL` | `gemini-3.5-flash-lite` | Cloud judge model |
| `VITE_IDLE_NUDGE_SECONDS` | 120 | Idle before a nudge |
| `VITE_FOCUSED_OFF_TASK_SECONDS` | 120 | Off task before a nudge, Focused |
| `VITE_LOCKED_IN_OFF_TASK_FRAMES` | 5 | Off-task frames before a nudge, Locked in |
| `VITE_LOCKED_IN_OFF_TASK_SECONDS` | 60 | Off-task time before a nudge, Locked in |
| `VITE_STILL_FRAME_INTERVAL_SECONDS` | 30 | Frame interval on a still screen |
| `VITE_CHANGE_CHECK_INTERVAL_MS` | 1000 | How often the screen is checked for change (starting value, tuned by evaluation) |
| `VITE_CHANGE_THRESHOLD_PERCENT` | 2 | Share of the downscaled frame that must change before a frame is read (starting value, tuned by evaluation) |
| `VITE_MAX_SESSION_MINUTES` | 180 | Maximum duration at setup |
| `VITE_SESSION_CAP_MINUTES` | 240 | Session cap, extensions included |
| `VITE_END_PROMPT_REMINDER_SECONDS` | 300 | Reminder after an unanswered end prompt |
| `VITE_END_PROMPT_INTERRUPT_SECONDS` | 60 | Interrupted after the reminder |
| `VITE_HEARTBEAT_SECONDS` | 60 | Session heartbeat |
| `VITE_HEARTBEAT_TIMEOUT_SECONDS` | 180 | Interrupted after no heartbeat |
| `VITE_JUDGE_TIMEOUT_SECONDS` | 30 | A judge call that takes longer is unclear (PRD 9.7's failed call) |
| `VITE_CALL_TIMEOUT_SECONDS` | 30 | Upper bound for any other awaited injected call (start, settle, save, reload, Buddy's reply) |
| `VITE_SAVE_MAX_ATTEMPTS` | 5 | Failed saves before the heartbeat stops and the stale rule frees the slot |
| `VITE_JOIN_WINDOW_MINUTES` | 10 | Routine join window |
| `VITE_SPOKEN_REPLY_LIMIT_SECONDS` | 30 | Spoken reply limit |
| `VITE_AWARD_MIN_SESSION_MINUTES` | 10 | Minimum session length for awards |
| `VITE_TIME_ZONE_CHANGE_DAYS` | 30 | Shortest gap between two time zone changes. **Must match `timeZoneChangeDays()` in `firestore.rules`** (8.1) |

Firebase config values (`VITE_FIREBASE_*`), the reCAPTCHA site key (`VITE_RECAPTCHA_SITE_KEY`), `VITE_APPCHECK_PROVIDER`, `VITE_APPCHECK_DEBUG` and `VITE_USE_EMULATORS` are environment variables too. The Firebase values are public identifiers, not secrets. `.env.example` lists every variable; real values go in `.env.local`, which git ignores.

## 10. Code quality

| Tool | Use and notes |
|---|---|
| Biome | Linting and formatting in one tool, used instead of ESLint and Prettier. Turn on its accessibility and React rules, and `useSortedClasses` for Tailwind class order. That rule is still experimental and its fix is marked unsafe, so check it against Tailwind v4 classes before relying on it |
| `tsc --noEmit` | Type check |
| Banned inference modes | `scripts/check-inference-modes.mjs` (`pnpm check:modes`), run by the pre-commit hook and CI, fails on any use of `PREFER_ON_DEVICE` or `PREFER_IN_CLOUD` (7.1) |
| Lefthook | Git hooks: Biome check and type check on commit (`pre-commit`), and the commit message check below (`commit-msg`). Needs the project to be a git repository first |
| commitlint | `@commitlint/cli` with `@commitlint/config-conventional`, run by Lefthook's `commit-msg` hook. Rejects any commit message that doesn't follow Conventional Commits, as set out in `AGENTS.md`. Add a CI step that checks the messages in each pull request too, since hooks can be skipped locally |

## 11. Testing

| Layer | Tools | What it covers |
|---|---|---|
| Unit and component | Vitest, Testing Library | The XState session machine, frame counting and nudge rules, streak and award calculations, routine occurrence maths, Zod schemas, components |
| Onboarding device checks | Vitest against the fakes in `src/lib/device/fakes.ts` | Prompt API availability and download, voice model cache readiness and download progress, speech pack status and install, and the combined missing-step list, including unsupported, cannot-run, abort and error paths. A parity suite runs the same scenarios against the real adapters, with the browser APIs stubbed, and the fakes, and asserts identical results, so a path one side allows and the other rejects fails a test. The voice cache test fills the Cache API through phonon-tts's own `resolveHubModel`/`fetchBytes`/`storeBytes`, so a package upgrade that changes the cache layout fails there, and a test asserts the package's `CACHE_NAME` |
| End to end | Playwright, the installed Chrome (`channel: "chrome"`), run locally only | Full flows: onboarding, sessions in both modes, routines, accounts. Gemini Nano, Phonon, speech recognition and screen capture sit behind small adapters with fakes, since they aren't available in CI |
| Security rules | Firebase Emulator Suite, `@firebase/rules-unit-testing` | Each user can only read and write their own records; stored times must equal `request.time`; the time zone change limit holds (8.1) |
| Model evaluation | Our own script and our own labelled screen recordings, run locally with the real Gemini Nano | Measures ship criteria S2 to S4b: false nudges, "done" on finished sessions, wrong "not done", and "done" on off-task sessions and on success screens for the wrong item. Run it before changing any prompt, schema, check or threshold, and before upgrading `firebase` or after a new stable Chrome |
| Privacy | Playwright with the real Chrome, plus the network log | Ship criterion S1: no request carries image data, and no request to the AI Logic (Gemini) service starts during an on-device call |
| Prompt contamination | Vitest | No prompt example may match an entity in the evaluation recordings or a list of banned brand names, so scores can't be inflated by tuning to the test set (7.1) |
| Background timers | Playwright, long-running | The heartbeat, reminder and still-screen timers stay on time with the session tab in the background for hours (7) |

**Auth end to end.** `pnpm test:e2e` runs Playwright under `firebase emulators:exec --only auth,firestore`, which sets the emulator host variables. Two guards keep a spec from signing a guest into the real project: `tests/e2e/global-setup.ts` fails the whole run unless both emulators answer, and `scripts/e2e-server.mjs` refuses to start the dev server unless `VITE_USE_EMULATORS` is true, both host variables are set and `VITE_FIREBASE_PROJECT_ID` matches the emulator project. Playwright always starts a fresh server on `127.0.0.1:3400` with `reuseExistingServer: false`, so it never reuses the developer's `pnpm dev` on `:3000`, which would run with the real project's config. The specs read and seed emulator records through the REST helpers in `tests/e2e/emulators.ts`, so they prove what the app wrote and can stand in for a returning account. The `@auth` specs check that a signed-out visit to any `/app/...` URL lands on sign-in, that an explicit guest with fake checks reaches the dashboard, that a missing onboarding step comes before it, that a returning account reloads on the dashboard without a detour, and that gate redirects and the brand link leave a clean history. They stay local with the rest, because they need the installed Chrome.

## 12. CI and deployment

- The code lives on GitHub.
- **Branches:** work happens on `development`. `main` is protected and changes only through a pull request from `development` that passes CI.
- **Checks:** GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and on pushes to `development` and `main`. Three check jobs run in parallel so the wall-clock time is the slowest job, not the sum: `lint` (commit-message check on pull requests, Biome, banned inference modes, typecheck, build with `.env.example` values), `unit` (unit tests), and `rules` (Firestore rules tests in the emulator). A gate job named exactly `checks` succeeds only when every check job succeeded — no check job can be skipped at the job level, so only `success` is accepted; branch protection may require that name, and the deploy job depends on it. The checks are grouped into three jobs because each extra job pays for its own checkout, toolchain setup and `pnpm install` (~30 s): splitting further would cost more in setup than it saves in parallelism. On pull requests whose diff cannot affect the rules (rules files, rules tests and their config, dependencies, or the workflow itself), the `rules` job still runs but skips every step after its relevance check — the emulator download and run is the slowest step. The relevance check fails closed: any error in the diff runs the tests. `rules` always runs in full on pushes to `development` and `main`, because the deploy ships the rules. `lint` and `rules` check out the full history on pull requests (for commitlint and the relevance diff) and shallow on pushes, which run neither; `unit` is always shallow. Java is set up only where the emulator runs, the `rules` job caches the Firebase emulator download keyed on the installed firebase-tools version, and every job installs with `pnpm install --prefer-offline` against the setup-node store cache. The workflow allows only `contents: read`: cache saves authenticate with the runner's own token, so they need no extra scope.
- **Deploys:** after the checks pass, a push to `development` deploys with the `development` GitHub environment, and a push to `main` with `production`. The deploy job builds with that environment's `VITE_*` secrets and runs the project's own `firebase-tools` with the deploy key in the `FIREBASE_SERVICE_ACCOUNT_TRYDAKORO` repository secret. One `firebase deploy --only hosting,firestore:rules,firestore:indexes` ships Hosting, the Firestore rules and the indexes together, so rules change only through git. Each environment can deploy only from its own branch.
- **Deploy key roles:** the service account behind the key needs Firebase Hosting Admin (added by `firebase init hosting:github`), Firebase Rules Admin and Cloud Datastore Index Admin.
- **While there's one Firebase project,** both branches deploy to the same live site (`trydakoro.web.app`) and the same Firestore rules, so a `development` deploy also replaces what's live. This is accepted until the separate development project exists.
- **No pull-request preview channels.** To check a branch, run it locally.
- End-to-end tests don't run in CI: they need the installed Chrome with Gemini Nano.

## 13. Not in the stack

| Left out | Why |
|---|---|
| Any backend or server functions | Not possible on the Spark plan. Trusted time uses the workaround in 8.1 until the project moves to the Blaze plan |
| Error tracking (such as Sentry) | Deferred until the first version works |
| Product analytics | Not until there is a first version to measure |
| DiceBear HTTP API, remote fonts or assets that track users | Privacy |
| Firebase Remote Config | Not needed yet. It's an option later for switching the judge model without a redeploy |

## 14. Checked before building

| Question | Result |
|---|---|
| Does Gemini Nano accept screenshots through Firebase AI Logic in `ONLY_ON_DEVICE` mode? | **Yes**, confirmed in internal tests |
| Can the on-device model load before the user clicks anything? | **Yes, confirmed** with a test page in Chrome 158 (Firebase JS SDK 13.4), with no user interaction on the page (`navigator.userActivation.hasBeenActive` stayed `false`): `initializeDeviceModel()`, `generateContent()` in `ONLY_ON_DEVICE` mode and a direct `LanguageModel.create()` all succeeded. The SDK's docs say a user interaction is needed only when the call **requires a download**. In Dakoro the download happens in onboarding, behind a button, so loading on app open works. No first-interaction fallback is needed |
| SDK behaviour behind 7.1 | **Confirmed by reading the SDK source (13.4.0)**: `PREFER_ON_DEVICE` falls back to the cloud as described; `ONLY_ON_DEVICE` has no cloud route; each call creates a session and destroys the previous one; the cancel signal only reaches cloud requests; `countTokens()` throws on the device; top-level config is ignored when a hybrid mode is set; App Check and sign-in headers are added only on the cloud path |
| Does `initializeDeviceModel()` warm the model? | **No.** In the test it resolved in 63 ms, but the first prompt after Chrome had the model unloaded took about 16 seconds; later prompts took about 0.25 seconds. To load the model for real (PRD 9.10), send a tiny warm-up prompt after `initializeDeviceModel()` |
| TanStack Start's static output for Firebase Hosting | **Confirmed** with a test build (Start 1.169.7, Vite 8.4, SPA mode): `dist/client/_shell.html` plus `dist/client/assets/`, and no `index.html`. Deploy `dist/client` with a catch-all rewrite to `/_shell.html` (see 3) |
| Prerendering `/`, `/privacy`, `/terms` in SPA mode | **Confirmed** end-to-end in a throwaway repro (Start 1.169.7, Router 1.170.46, Vite 8.4, React 19): `spa.maskPath: '/app'` plus explicit `pages` plus `prerender: { autoStaticPathsDiscovery: false, crawlLinks: false }` plus the conditional root `ClientOnly` plus `ssr: false` on `/app` emits content HTML for the three pages and hydrates clean on `/`, `/privacy`, `/terms`, `/app` and unknown URLs. The default `maskPath: '/'` silently drops the `/` content page, and removing the root `ClientOnly` without a replacement reintroduces React #418 (upstream issue #8473, still open) |
| Exact judge model ID | **Agreed**: `gemini-3.5-flash-lite`, configurable through `VITE_JUDGE_MODEL` |
| Does `LanguageModel.availability()` say why Nano can't run? | **No.** It resolves to `unavailable` with no reason; the cause is only in `chrome://on-device-internals`. The onboarding check therefore returns an empty reasons list and the UI uses generic wording. A rejected `availability()` call (for example a Permissions-Policy `NotAllowedError`) is the only case that carries a message. |
| Does a Nano download survive a reload or an abort? | **Not documented.** Chrome owns the download, and the Prompt API spec says aborting session creation may abort the download or may continue it; neither the docs nor the spec say whether `downloadprogress` events stop. Onboarding does not re-attach automatically: `create()` needs user activation while the state is `downloadable` or `downloading`, so the Nano step shows a "Continue download" button and its click calls `downloadNano()`. Our own listener ignores progress after an abort (`src/lib/device/prompt-api.ts`), which is the only guarantee we make. |
| Can Chrome run on-device speech recognition? | **Partly, and the quality decides.** On Chrome 158 (macOS), a read-only probe returned `unavailable` for `{ langs: ['en-US'], processLocally: true, quality: 'dictation' }` and `downloadable` for the same options with `quality: 'command'`, for both `en-US` and `en-GB`; `conversation` was also `unavailable`. Chrome reads the member (MDN and the spec list it, the spec default is `command`, and `'bogus'` throws a `TypeError`), so the pack, not the option, is missing. Onboarding therefore probes both qualities and keeps the first that is already `available`, else the first downloadable one (`src/lib/device/speech.ts`); requiring dictation would turn voice input off on this device, and letting a downloadable dictation pack win would bring the step back although command already works. With `processLocally: false`, dictation returned `available`, which is server recognition and not allowed. |
| Biome's Tailwind class sorting | Experimental, accepted. It only affects development; if it misbehaves, turn the rule off |

## 15. Landing art

**Where it lives.** The generated images sit under `src/assets/landing/` (`hero/`, `sections/`, `stickers/`, `icons/`). Every manifest import carries `?no-inline`, so Vite always emits hashed files instead of inlining the small ones as base64 into JS; hashed images reach the build output once a page imports the manifest. The manifest is split per group (`src/landing/hero-art.ts`, `section-art.ts`, `sticker-art.ts`, `icon-art.ts`, with shared types and id unions in `src/landing/art.ts`): one entry per asset with its dimensions, AVIF/WebP `srcset` strings built from Vite imports, a fallback `src`, alt text (scene alts name Eri, the mascot; stickers and icons are decorative with `alt=""`), and a tiny blurred placeholder for the paintings. Import only the group needed, so the other groups stay out of the chunk. A unit test checks every entry against `src/landing/art-files.generated.json`, which the build script probes from the actual files.

**Formats and sizes.** Scenes are painted edge to edge and work in both light and dark mode; fades are added in CSS by the page, never baked in. Stickers and icons keep real alpha and are WebP-only; only the paintings ship AVIF + WebP.

| Group | Formats | Widths | Why |
|---|---|---|---|
| Hero scenes (5) | AVIF + WebP | 640, 1024, 1600 (2400 skipped: above the source width) | AVIF is served first for higher fidelity at a similar size budget, and can be larger than WebP on smooth-gradient scenes; WebP as the fallback |
| CTA band | AVIF + WebP | 640, 1024, 1600, 1913 (the source width) | Same pairing; the top width keeps full source detail |
| Section paintings (4) | AVIF + WebP | 480, 800, 1200 | Same pairing, smaller widths for smaller slots |
| Eri stickers (5) | WebP with alpha | 256, 512 | Small overlays; alpha preserved |
| Marquee icons (20) | WebP with alpha | 96, 192 | They render at about 48px; 192 covers 2x displays |

**Quality per group.** AVIF quality and chroma are fixed per scene in the script: the CTA dusk sky gets q70 with 4:4:4 (it smears at q50); hero scenes range from q50 with 4:2:0 for the densest grain up to q65 with 4:4:4 where the size budget allows; section paintings stay at q50 with 4:2:0. WebP is q80 for scenes and q85 for stickers/icons throughout. The largest files stay within the targets (hero 1600w AVIF ≤ ~180 KB, section 800w AVIF ≤ ~90 KB, icon 96w ≤ ~8 KB).

**How to regenerate.** The source PNGs are not stored in the repository; images are regenerated from the best available reference when needed with `node scripts/build-landing-art.mjs --src <art-dir>` from the repository root (needs `ffmpeg`, `cwebp` and `avifenc` on PATH). `scripts/landing-art-sources.sha256` lists the checksums of the approved originals, and the script warns when a source no longer matches. The script rewrites the images, the placeholders module and the file list; the build itself never runs it.
