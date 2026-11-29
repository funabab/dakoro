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

**Theme on first paint (PRD 9.15).** The inline `theme-init.js` runs in the root document head of the SPA shell. It reads `heroui-theme` and applies the resolved `light` or `dark` class and `data-theme` before the stylesheet paints. An absent or unrecognised value follows the system. After hydration, one HeroUI `useTheme` instance manages the same storage and DOM attributes. The shared `ThemeToggle` shows System, Light and Dark as separate choices so the user can return to following the OS. No app page carries a theme button (sign-in, onboarding, the shell, the dashboard, session views, picture-in-picture): the app follows the system preference and the choice lives in Settings only (owner, round 4). Light and dark are checked with browser emulation.

**Component showcase.** In development, `/design-system` loads a separate showcase module with the tokens, materials and interactive component states. Checking those states on one page catches drift across the app and landing page. Production builds omit the module and the route renders the not-found placeholder. `/app` holds the app placeholder (PRD 9.16).

**App screens (onboarding design slice).** The app's styles enter through `src/app/app.css`, which, like the landing's set, imports only the HeroUI component styles the app uses and then `components.css`. App screens use the calmer type scale: `text-h1` or `text-h2` for step titles and body text for the one line under them, because the landing's display sizes are too loud for a task screen. Download progress shows only what Chrome reports, a 0 to 1 fraction: an indeterminate look while it sits at 0 and while Chrome unpacks at 100%, a spring on each new report, nothing moving between reports, never backwards, and no time estimate, because Chrome gives no honest basis for one. The dev-only `/preview/onboarding` route shows every screen and state of the slice for review; it is guarded like `/design-system`, so production renders not-found.

**App shell (design slice, round 2).** The signed-in app has no top bar: the owner ruled out a full-width bar with a bottom border for the app as for the landing, because it suits square buttons and not our rounded language. Navigation is a sidebar that collapses to an icon rail (`src/app/shell/`). The rail keeps every icon at the same x as the expanded sidebar and only clips the labels, so nothing jumps sideways; labels move into HeroUI Tooltips, which keyboard focus also opens. The collapsed state is stored in `localStorage` under `dakoro-sidebar`, not in the account, because it is about this screen's width and not the person; Cmd/Ctrl+B toggles it. Phones get one compact menu button that opens a HeroUI Drawer holding the whole sidebar; the owner dropped the round-2 dock because it made the content area feel narrow, and on phones the content sheet loses its inset so it uses the full width. The sidebar is a flush band of toned paper with the content as an inset paper sheet; the floating printed panel was dropped because it read as hovering over the UI (owner, round 2). A guest's account area renders no sign-out and no account menu at all (PRD 9.2), which `shell.test.tsx` checks.

**Sign-in and step stages (design slice, rounds 2 and 3).** Sign-in is one layout (`SignInGlimpse` behind `SignInScreen`): a quiet column with the headline "Your seat's ready." beside a stage that pictures a session. The owner chose it over the two painted directions because it is the layout people already know and the painting took too much attention. The Google button is our printed plum primary with Google's "G" in its standard colours on a white plate, so the product keeps one primary style and ships no Roboto. Eri never speaks during sign-in or setup (owner, round 2): on sign-in it only changes pose with the button in focus. 

**Onboarding steps (design slice, round 3).** Steps are frameless, single centred columns with one title and at most one short line of instruction; facts are icons with two or three words, because the owner found text in several places cluttered and the step tracker already names the step. The download step (`DownloadStep`, used for Gemini Nano and Buddy's voice) is one composition: Eri's trail (the chosen progress concept; brushstroke and paint jar are removed), one slot and one live line. The slot holds the Download button, a spinner while Chrome reports nothing, the percentage, then Continue, all in the same place, so Continue belongs to the progress instead of sitting under a card. No jump between phases is a rule: every part has a fixed height in every phase, content swaps by opacity and scale only, text lines reserve their space (two lines on phones), and the percentage has three fixed digit cells re-centred with a transform so gaining a digit moves nothing. Buttons sit outside the HeroUI ProgressBar because a progressbar's children are presentational. The owner picked size M in one centred column with the constant title "Gemini Nano" (round 3): Continue and the "All set" line already say it is ready. The smaller size and the two-column layout are removed as choices; phones (860px and narrower) still get the compact measurements, because the M trail doesn't fit a 390px screen.

**The remaining onboarding steps (design slice, round 5).** Buddy's voice and the speech pack reuse the download composition, so the three steps look and behave as one. Each step passes its own live lines to `TrailProgress` (`notes`), because Gemini Nano's ("It's a big one") are wrong for a 66 MB model. The speech pack step (`SpeechStep`, titled "Your voice" to pair with "Buddy's voice") has no percentage: Chrome installs the pack and reports only whether it worked, so Eri waits at the start under a spinner while the line says "Chrome may ask you to confirm.", then walks the whole trail at once when it is in. On the trail Eri waves before the start, thinks while Chrome reports nothing, walks while a report carries it forward and cheers on arriving. All of the trail's poses come from the app's pose set (round 8: the owner had wave, think and cheer redrawn so the trail is one batch of art; before that they were the landing stickers). The walk is two frames (`eri-walk-a`, `eri-walk-b`) stacked in the same box as the other poses, so nothing changes size: CSS swaps them in one step, never by crossfade, on a 600ms clock that starts with the 300ms hop, so the feet change as Eri lands. Reduced motion shows the first frame only. A failed install offers Try again and Skip in the same slot; Skip turns voice input off. Buddy setup (`BuddySetupStep`) is one fixed-height column: the avatar being picked at full size, the name field (placeholder "Friend", so an empty field keeps the default), the picker, then Skip and Continue. `BuddyAvatarPicker` in `src/app/buddy/` is the reusable part, also meant for Settings (PRD 9.15): Eri is always the first option, then an endless scroll of characters in the chosen style, in a HeroUI ListBox with a grid layout (arrow keys move in two dimensions) that adds 36 characters whenever the scroll nears its end. A character is its style plus a seed (`<style>-<index>`), so the same position always gives the same face. Styles are switched by their own faces instead of words. The first five styles (Thumbs, Critters, Moods, Sprouts, Bottts Neutral) were chosen because they are characters, not portraits of people, and need no attribution; the owner added eight more in round 6, including portraits and four that need a credit (see "Buddy's avatar styles" below). The dashboard loads only the style in use.

**Dashboard (design slice, round 4).** The owner replaced the four-card grid with a page built around one composer (`src/app/dashboard/`), because goals can be long and the layout is the one people know from agent chat apps. `Composer` is a HeroUI TextArea with no box of its own inside a printed frame; it grows with the text through CSS `field-sizing: content` (the app is Chrome-only), Enter starts and Shift+Enter adds a line. It has no microphone (owner, round 4): on-device transcription is weak, and in the chat with Buddy Gemini Nano can make sense of its mistakes, while a typed goal would expose them, so voice input exists only in that chat and a goal is typed or dictated with the user's own software. Its placeholder is a goal example picked at random each time the field mounts, from `GOAL_EXAMPLES` in `session-setup/setup.ts` (the only place the list lives); it replaced the starter goals a first visit used to show, so a user with no sessions sees no Again list at all. Buddy's avatar sits beside the greeting above the composer, and nowhere else on the page: empty states keep Eri as the mascot whatever avatar the user chose. Under the composer, `AgainList` shows recently completed sessions as plain rows; pressing one fills the composer and starts nothing. `Upcoming` is a full-width day view modelled on Google Meet's home: the date, a strip of seven days that starts today (past days have nothing upcoming, so the strip rolls forward and does not show Monday to Sunday), and one tinted, borderless row per occurrence with Join or Skip inside it. Check-ins and recent activity sit side by side below. Two quiet buttons at the top jump to check-ins (which only live here) and open the Activity page. The check-in graph fills its card: 20 equal `1fr` columns of square cells, so the gap to the left and right edges is always the same; a fixed cell size left the grid stuck to the left (owner bug report, round 4).

**Session setup (design slice, rounds 4 and 5).** The owner kept both setups, because not everybody likes the chat approach (`src/app/session-setup/`). `SetupComposer` is the dashboard's: where, how long and mode are chips in the composer's bar that open a HeroUI Dropdown or Popover, they hold the user's defaults, and send starts the session in one step. `SetupModal` is the same setup as a form in a HeroUI Modal, opened by Start session in the sidebar and the phone drawer: a multi-line goal field, then labelled rows (Where, How long, Mode, Watching for) and a Start session button. The modal keeps the Watching line's row at a fixed height so typing a goal moves nothing. Both read the same options (`PLACES`, `MODES`), share `useKeyNames` and end in `toSessionSetup`, so they cannot drift apart. The duration slider runs over the indices of the PRD's fixed steps (5, 10, 15, 25, 30, 45, 60, cut at the developers' maximum) so the stops are evenly spaced, with a HeroUI NumberField beside it for anything up to the maximum; React Aria would announce the index, so `DurationPicker` sets the thumb's `aria-valuetext` to the minutes ("25 minutes") through the thumb's `inputRef`. The NumberField's stepper is fixed once in `design-system/components.css`: HeroUI sizes the group for a 1px border, so under the 2px printed border the row was taller than the box and the − and + buttons were cut off at every width; the row now fills a 40px box exactly and the buttons are plain cells with one dividing line each. On phones the chips show words without icons, so all three can be read in one row. The "Watching for" line is a HeroUI TagGroup that appears once the goal has text on a this-device session; clearing every name prepares them again. `prepareKeyNames` in `setup.ts` is a stand-in for Gemini Nano and must be replaced. With a session running elsewhere the composer is locked and the modal says "A session is in progress" (PRD 9.4). Setup ends by handing the session view `SessionSetup`: `{ goal, where, minutes, mode, keyNames }`, with no `mode` and no key names for an offline session.

**Eri, the mascot.** Eri (short for Yoruba "Ẹ̀rí ọkàn", conscience) is Dakoro's brand face. Buddy is the user's AI partner, and Eri is Buddy's default avatar (owner, round 4; this replaces the earlier rule that Buddy is never Eri): until the user picks a DiceBear character Buddy wears Eri, and the user can go back to Eri at any time. `BuddyAvatar` in `src/app/buddy/` draws either one from a `BuddyAvatarChoice`. When Buddy is Eri the avatar is the head-and-shoulders pose `eri-head-calm` (owner, round 7), which is framed for a round crop, so it fills the circle without the scale and nudge the full-body sticker needed; the picker's Eri cell uses the same pose. Everywhere else Eri stays the mascot: empty states and onboarding art use Eri whatever avatar Buddy has. Screens where something went wrong show the `oops` pose (the can't-run step, a failed speech pack install, a failed sign-in), still without a speech bubble. `eri-perch` is in the pose set but unused: no screen has Eri sitting on a card edge, and one was not added just to use it. The model sheet is the landing sticker set (`eri-*` in the landing art manifest): a low plum bean with one short right-bent tuft, dark-plum oval eyes, a small curved smile and a honey-gold anchor charm. Eri appears on the landing page and brand kit in the painterly style, used sparingly as decoration (FAQ corner, footer, Get-the-link panel).

**Buddy's avatar styles (owner, round 6).** The picker offers 13 DiceBear styles, listed with their licences in `src/app/buddy/styles.ts` (plain data, so the planned credits page can read it; a test keeps it equal to each style's own `meta` block in `@dicebear/styles`). Each style's data is its own chunk, loaded when that style is first drawn: opening the picker loads only the style in view, not all 13 (about 890 KB of JSON before compression). The style buttons therefore show small SVG faces drawn ahead of time into `src/app/buddy/faces/` by `node scripts/build-buddy-faces.mjs`; run it after changing a `face` or upgrading DiceBear (the test fails if a face is stale). The buttons show faces without names (owner), in one row that scrolls sideways, with an edge that fades only while more lies beyond it; a mouse wheel moves the row, and arrow keys move through it. DiceBear 10 has no dog or cat style, so the owner's "dogs" and "cats" are not in the list; adding them would need a remote API or another library, which the privacy rule above excludes.

| Style (`id`) | Artist | Licence | Credit required |
|---|---|---|---|
| Critters (`critters`), Sprouts (`sprouts`), Blobs (`thumbs`), Moods (`moods`) | DiceBear | CC0 1.0 | No |
| Pixel people (`pixel-art`), Pixel faces (`pixel-art-neutral`) | DiceBear | CC0 1.0 | No |
| People (`avataaars`), Faces (`avataaars-neutral`) | Pablo Stanley | Free for personal and commercial use (avataaars.com) | No |
| Robots (`bottts-neutral`) | Pablo Stanley | Free for personal and commercial use (bottts.com) | No |
| Adventurers (`adventurer`), Adventurer faces (`adventurer-neutral`) | Lisa Wischofsky | CC BY 4.0 | Yes: "Remix of Adventurer by Lisa Wischofsky, CC BY 4.0", with links to the source and the licence |
| Emoji (`fun-emoji`) | Davis Uche | CC BY 4.0 | Yes: "Remix of Fun Emoji Set by Davis Uche, CC BY 4.0", with links |
| Big smiles (`big-smile`) | Ashley Seo | CC BY 4.0 | Yes: "Remix of Custom Avatar by Ashley Seo, CC BY 4.0", with links |

The four CC BY 4.0 styles must be credited somewhere in the app before release. A credits page is planned and not built; until it exists these four styles must not ship to production. The exact credit sentence for each style is `meta.license.text` in its definition file.

**Landing navigation.** The logo and action controls float independently so they stay legible without covering the hero with a bar. A controlled HeroUI modal owns focus trapping, Escape, focus return and scroll locking. The menu uses a CSS clip-path reveal anchored to the trigger. Lenis pauses for the lifetime of the portal. Section links wait for the portal to detach before focusing and scrolling to the native fragment target. Reduced motion skips the reveal and pointer movement. The initial render shows the closed menu and the desktop CTA fallback without reading browser state.

**Landing page.** `/` is prerendered static HTML (see 3), assembled from the design system: Hero, Who-for, How a session goes, Privacy, FAQ, final CTA and footer, one stylesheet per section under `src/landing-page/styles/`. The primary Button is a printed object — it lifts over its ink shadow and peel-wipes on hover, squashes on press; flat variants dip instead, and reduced motion keeps colour feedback only. The illustrated cursors are ten 28px PNGs in `public/cursors`, served 1x/2x with a 3px hotspot and applied only on `(hover: hover) and (pointer: fine)`. Lenis adds smooth wheel scrolling only under `prefers-reduced-motion: no-preference`; it drives the native scroll position, so sticky, pinned, anchor and keyboard scrolling keep working, and it pauses while the nav modal is open. `styles/bands.css` gives Who-for, Privacy and the footer their own tones, with gradient melts confined to each section's own padding so no text ever sits mid-melt.

**How a session goes.** Desktop pins a 900svh track and maps scroll progress onto three live product scenes (real HeroUI components) with eased dwell plateaus, so every state stays readable at a normal scroll speed. Phones, tablets and reduced motion stack the three steps and play each scene once, resting on the moment the copy describes. Both layouts are prerendered together and CSS alone chooses one, so hydration never changes the page height; the section's CLS contribution is zero (the Steps layout was verified on the production build at 1440 and 390).

**No remote assets: landing scope.** The ban in 13 covers anything that phones home (avatar APIs, analytics, remote fonts). On the public landing page a click-to-load YouTube embed is allowed: no request of any kind goes to YouTube before the visitor clicks play (facade pattern — the iframe mounts only when the dialog opens), and the privacy page says so honestly. Fonts and art stay self-hosted everywhere; the rule is unchanged for the app itself.

**Emoji pack.** No system-rendered emoji anywhere in `src/` (a unit test fails on any raw emoji character): every emoji is a self-hosted file rendered by the reusable `<Emoji name="…">` component in `src/design-system/Emoji.tsx`. Animated versions come from Google's Noto Animated Emoji (https://googlefonts.github.io/noto-emoji-animation/, CC BY 4.0); the static reduced-motion fallback and no-animation source is Noto Emoji (https://github.com/googlefonts/noto-emoji, Apache 2.0 for the image resources). Only the emoji in use are vendored, under `public/emoji/` as `<name>.webp` (animated, 64px — about 2x the 24px display size, every other frame kept) plus `<name>.svg` (static vector fallback). `<Emoji>` shows the animation by default, the static SVG under `prefers-reduced-motion`, and always sets explicit `width`/`height`; it takes an optional `label` for an accessible name and renders `aria-hidden` otherwise. To add one: download the codepoint's `512.webp` from `https://fonts.gstatic.com/s/e/notoemoji/latest/<codepoint>/512.webp` and its SVG from the `2D/svg/` directory of the Noto Emoji repo, shrink the animation to 64px, save both as `public/emoji/<name>.*`, and add the name to the map in `Emoji.tsx`. Attribution for the future credits page: "Animated emoji: Noto Animated Emoji by Google, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), source https://googlefonts.github.io/noto-emoji-animation/. Static emoji: Noto Emoji by Google, licensed under the Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0), source https://github.com/googlefonts/noto-emoji."

## 5. State, data and validation

| Technology | Version | Use and notes |
|---|---|---|
| XState | 5 | **The session lifecycle**: setup, intro, sharing, watching, nudge states, end prompts, Extend or Continue, the reminder and Interrupted timers, and the heartbeat. Every rule in PRD 9.4 to 9.7 maps to a state or a transition. The machine is tested without a browser |
| TanStack Query | 5 | Firestore reads and writes for the dashboard, activity, routines, awards and settings: caching, loading states and integration with Router loaders |
| Firestore live listeners | (Firebase SDK) | Only where live updates are needed, such as the "A session is in progress" check |
| TanStack Form | latest | Forms: routine creation and editing, settings, session setup |
| Zod | 4 | One schema per Firestore document type, form, model output (frame readings, judge verdicts) and the environment configuration. Validate every model response before use |

## 6. Firebase

| Service | Use and notes |
|---|---|
| Firebase JS SDK | **Exactly 13.4.0**, with no `^` or `~` in `package.json`. Hybrid on-device inference relies on internal SDK code (see 7.1) that may change between releases. Before any upgrade, re-run the privacy check and the model evaluation (11) |
| Authentication | Google sign-in (popup) and anonymous guests. Upgrading a guest links the Google credential to the anonymous user. Signing in to an account that already has data deletes the guest's data (PRD 9.2). **Delete the guest's Firestore records while still signed in as the guest, before switching accounts**; afterwards the security rules would block the delete |
| Cloud Firestore | All stored records. Security rules limit each user to their own records by user ID. **Claim the one-active-session slot in a transaction**, so two tabs starting at the same moment can't both win. **Every stored time is `serverTimestamp()`, and the rules require it to equal `request.time`** (8.1) |
| Firebase AI Logic | Every model call (see 7). `InferenceMode.ONLY_ON_DEVICE` for Gemini Nano, `InferenceMode.ONLY_IN_CLOUD` for the judge |
| App Check | reCAPTCHA Enterprise token on every **cloud** AI Logic call. On-device calls never carry a token: the SDK adds App Check and sign-in headers only on the cloud path. The provider is reCAPTCHA Enterprise or v3 (`VITE_APPCHECK_PROVIDER`), and `VITE_APPCHECK_DEBUG` prints a debug token for local testing. Use **one Firebase app instance** for everything (`src/lib/firebase.ts`, created lazily in the browser, never during prerendering): the judge needs Authentication on the same app, because the SDK attaches the user's sign-in token to cloud calls only from that app, and per-user rate limits depend on it |
| AI Logic rate limits | Per-user cap on calls to the cloud model |
| Hosting | Static SPA files. A preview channel for each pull request, production from `main` |
| Emulator Suite | Local Auth and Firestore for development (`VITE_USE_EMULATORS=true`) and the security-rules tests. Needs Java 21 or later |
| firebase-tools | CLI for emulators and deploys |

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
| Screen-change detection | Our own code: `OffscreenCanvas` in a Web Worker | Every change-check interval, compare a small, downscaled frame with the last one. Send a frame to Nano only when at least the change threshold changed, or the still-screen interval passed. No library |
| Session timers | A Web Worker | Chrome throttles timers in background tabs, and the session tab is in the background for hours. Drive the heartbeat, the end-prompt reminder and Interrupted timers and the still-screen interval from the Worker, and prove with a test (11) that they stay on time in a background tab |
| Calming music | `HTMLAudioElement` | Bundled royalty-free tracks on a loop (provided by the project owner) |

Browser support is desktop Chrome only. **The minimum tested version is Chrome 158.** Chrome updates itself, so re-run the privacy check and the model evaluation (11) when a new stable Chrome ships. Every API above is feature-detected.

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
- **Loading:** `initializeDeviceModel()` alone doesn't load the model into memory (see 14). Follow it with a tiny warm-up prompt, through the same queue. Chrome can unload Nano on its own, and the SDK has no unload method, so warm it up again when the user opens session setup (PRD 9.10).
- **Prompts work on any site** (PRD principle 6): no app-, site- or brand-specific wording, examples or tuning, and no hand-kept lists of names. A test enforces it (11).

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

- **Recorded times come from Firestore's servers.** Every stored time (session start and end, completions, extensions, joins, skips, time zone changes) is written as `serverTimestamp()`, never as a client `Date`. The security rules reject any write whose time field isn't exactly `request.time`, for example `request.resource.data.startedAt == request.time`. Streaks and awards are worked out only from these times.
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
| End to end | Playwright, the installed Chrome (`channel: "chrome"`), run locally only | Full flows: onboarding, sessions in both modes, routines, accounts. Gemini Nano, Phonon, speech recognition and screen capture sit behind small adapters with fakes, since they aren't available in CI |
| Security rules | Firebase Emulator Suite, `@firebase/rules-unit-testing` | Each user can only read and write their own records; stored times must equal `request.time`; the time zone change limit holds (8.1) |
| Model evaluation | Our own script and our own labelled screen recordings, run locally with the real Gemini Nano | Measures ship criteria S2 to S4b: false nudges, "done" on finished sessions, wrong "not done", and "done" on off-task sessions and on success screens for the wrong item. Run it before changing any prompt, schema, check or threshold, and before upgrading `firebase` or after a new stable Chrome |
| Privacy | Playwright with the real Chrome, plus the network log | Ship criterion S1: no request carries image data, and no request to the AI Logic (Gemini) service starts during an on-device call |
| Prompt contamination | Vitest | No prompt example may match an entity in the evaluation recordings or a list of banned brand names, so scores can't be inflated by tuning to the test set (7.1) |
| Background timers | Playwright, long-running | The heartbeat, reminder and still-screen timers stay on time with the session tab in the background for hours (7) |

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

**Eri pose set (app, rounds 7 to 9).** The owner-approved pose set lives apart from the landing art, in `src/assets/eri/`, because the app uses it and the landing page doesn't: six head-and-shoulders poses framed for a circular avatar (`eri-head-calm`, `-curious`, `-thinking`, `-talking`, `-cheer`, `-oops`), two walk frames that face right and share a baseline (`eri-walk-a`, `eri-walk-b`), and two full bodies (`eri-perch`, `eri-oops`). Round 8 added `eri-wave`, `eri-think` and `eri-cheer`, redrawn at the same scale and baseline as the walk frames and `eri-oops`, so every pose on the trail swaps in place. Round 9 added `eri-sleep` and `eri-point`, the last two redraws, on the same baseline. The app's `Eri` component now takes all six of its poses (wave, think, cheer, oops, sleep, point) from this set, so no app screen draws a landing sticker: mixing the two batches put old and new art side by side on the empty dashboard and on sign-in. `src/app/no-landing-stickers.test.ts` fails if anything under `src/app/` imports the landing sticker art. The landing page keeps its own five stickers. Files are `<id>-<width>w.avif` and `.webp` at 256 and 512 (Eri is drawn at 44 to 120 CSS pixels, so 512 covers 2x). Unlike the landing stickers they ship AVIF too (q60, alpha q80, 4:4:4), which is about a third smaller than the q85 WebP at the same width; WebP stays as the fallback. Poses are scaled as whole square canvases and never trimmed, because cropping would break the circular framing and the shared baseline. `src/app/eri-art.ts` is the manifest and `node scripts/build-eri-art.mjs --src <eri-art-dir>` rebuilds the files and the list the manifest test checks.

**How to regenerate.** The source PNGs are not stored in the repository; images are regenerated from the best available reference when needed with `node scripts/build-landing-art.mjs --src <art-dir>` from the repository root (needs `ffmpeg`, `cwebp` and `avifenc` on PATH). `scripts/landing-art-sources.sha256` lists the checksums of the approved originals, and the script warns when a source no longer matches. The script rewrites the images, the placeholders module and the file list; the build itself never runs it.
