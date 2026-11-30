<div align="center">

<img src="public/app-icon-192.png" alt="" width="96" height="96">

# Dakoro

**A focus companion that runs in your browser and sits with you while you work. Buddy, your AI body double, reads your screen on your device, nudges you only when it's sure you've drifted, and at the end works out whether you finished.**

Dakoro (da-KOH-roh) comes from the Yoruba word *ìdákọ̀ró*, "anchor".

**[Try it: trydakoro.web.app](https://trydakoro.web.app)**

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
![#BuildHybridAI 2026 · Web/Chrome](https://img.shields.io/badge/%23BuildHybridAI_2026-Web%2FChrome-orange)

<img src="docs/media/session.gif" alt="Buddy's picture-in-picture window sits over a blog post draft. The user switches to a video page; Buddy's emoji goes from calm to curious to thinking, then the window says 'Looks like you've drifted. Still on it?'. The user goes back to the draft and Buddy is calm again." width="720">

</div>

**Hybrid by task.** Every model call goes through the Firebase AI Logic SDK, and Dakoro picks where each job runs:

- **On a computer with Gemini Nano**, everything that sees your screen or talks to you runs on the device in `ONLY_ON_DEVICE` mode, which has no route to the cloud.
- **On a computer without Gemini Nano**, Dakoro reads the words on the screen with in-browser OCR, redacts private details on the device, and sends only that text to cloud Gemini (`ONLY_IN_CLOUD`).
- **At the end of a session**, cloud Gemini (`PREFER_IN_CLOUD`) reads a text log of the session and decides whether you finished. If the cloud can't answer, Gemini Nano on your device decides instead.

No image of your screen ever leaves your computer, on any route.

---

## For judges

> **Best tested on a computer that can run Gemini Nano** ([hardware requirements](https://developer.chrome.com/docs/ai/get-started)). That's the experience Dakoro is built around: the screen is read on your device and nothing about it leaves.
>
> **No Gemini Nano? Dakoro still works, as a fallback.** It tells you so before your first session. Your screen is read by OCR on your device, private details are redacted on your device, and only the redacted text goes to Gemini through Firebase AI Logic. Buddy keeps time and nudges you, but doesn't hold a conversation in this mode.
>
> **The cloud quota is small and shared.** This project runs on Firebase's free Spark plan. Its Gemini quota is 20 requests a day and 15 a minute, shared by everyone using the live site. A typical session in the fallback mode needs more than that, so it may be used up when you test. When the quota runs out mid-session, Dakoro stops the session, marks it Interrupted (which never counts against you) and explains why. On a computer with Gemini Nano the quota only matters for the end-of-session verdict, and Gemini Nano answers when the cloud can't.

**What you need**

- Desktop **Chrome 148 or later**. You don't need to turn on any flags: the Prompt API is on by default for web pages from Chrome 148. Dakoro is tested on Chrome 158.
- Ideally, a computer that can run Gemini Nano (see above). `chrome://on-device-internals` shows whether Chrome can run it, and if not, why. Onboarding tells you which mode you're in: a computer without Gemini Nano gets a notice titled "Your screen stays on this computer" and downloads the text reader instead of the model.
- About 10 minutes the first time. Chrome downloads Gemini Nano (several GB, once per browser) and Dakoro downloads Buddy's voice (about 66 MB).
- No account: choose **Continue as guest**.

**A 10-minute test**

1. **Sign in and set up (3–8 min).** Open [trydakoro.web.app](https://trydakoro.web.app) → **Meet Buddy** → **Continue as guest**. Follow onboarding:
   - the Gemini Nano download, with progress;
   - Buddy's voice;
   - Chrome's speech pack (optional: **Skip** turns voice input off);
   - Buddy's look and the name it calls you (optional).
2. **An on-screen session (5 min).**
   - On the dashboard, type a goal such as *"Write a short paragraph about my weekend in a Google Doc"*. A "Watching for" line appears as you type; Gemini Nano writes it on your device.
   - Choose **This device**, **5 minutes** and **Focused** mode.
   - Start the session. Let Buddy introduce itself (or **Skip**), and tell it your plan by typing or with the mic.
   - **Share screen** and choose **Entire screen**. Buddy's window opens on top. If Chrome blocks it, click **Open Buddy window**.
3. **Drift.** Spend 2 minutes on an unrelated site, such as a video site.
   - Buddy's emoji moves calm → curious → thinking → talking, and it says once: *"Looks like you've drifted. Still on it?"*.
   - Go back to the task and the nudge fades.
4. **The verdict.** End the session, or let the time run out.
   - The judge reads the text log and returns *done*, *not done* or *unclear*, with a one-to-three-sentence summary.
   - If it says *not done* and you think you finished, answer **"Did you actually finish, and I got it wrong?"** with Yes. You always have the last word.
5. **Check the privacy claim yourself (optional).** Keep DevTools → Network open during steps 2–4. With Gemini Nano, reading the screen makes no network requests. The one model request goes to the Gemini API through Firebase AI Logic when the session ends, and its body is text.
6. **The rest.**
   - Try an **offline session** (**Away from the computer**: Buddy keeps time and checks in when it's up).
   - Look at your streak, the check-in graph and **Achievements**.
   - Create a **routine** and add it to your calendar.

The live site is frozen for the submission and judging period, so what you test is the version submitted.

**If something doesn't work**

| What you see | Why, and what to do |
|---|---|
| The notice "Your screen stays on this computer" | Chrome can't run Gemini Nano here, so Dakoro uses the fallback mode. See `chrome://on-device-internals` for the reason |
| The session stops with a message about the free AI limit | The shared cloud quota is used up for now. The session is marked Interrupted and never counts against you. Try a computer with Gemini Nano, or try again later |
| No microphone anywhere | Chrome's on-device speech pack isn't available. Voice input stays off, and typing works everywhere |
| Buddy's window didn't open | Chrome needs a recent click. Use **Open Buddy window** in the session tab |
| Sharing a window or tab is refused | Buddy needs the whole screen, so it sees what you actually switch to. Choose **Entire screen** |

---

## Why Dakoro

I get distracted easily. A task I mean to finish in one sitting slides into a feed, a dozen tabs and a lost afternoon. But I follow through when someone is with me and I'm accountable to them. The task is the same; being accounted for is what changes. I built Dakoro to get that on demand, privately, for anyone who works the same way, whether that's because of ADHD or plain procrastination.

There's a name for this: *body doubling*, working with someone else present.
- In a survey of 220 people who body double, 186 said they were more likely to finish a task with another person there. The study notes that "the other presence does not necessarily need to be a real person to work" ([Eagle et al., 2024](https://doi.org/10.1145/3689648)).
- Human body doubles have a cost, though. Developers with ADHD describe having to "constantly manage professional reputation and sacrifice personal privacy", and some are turning to AI for the accountability without the watching ([Pimenova et al., 2026, preprint](https://arxiv.org/abs/2609.21254)).
- In a small controlled study, adults with ADHD worked faster with either a human or an AI body double than alone, with no significant difference between the two ([Ara et al., 2025, preprint, 12 participants](https://arxiv.org/abs/2509.12153)). That's a signal, not proof.

Timers and focus apps don't notice what you're doing, and they can't tell whether you finished. A screen-aware companion could, but only if your screen stays private. Gemini Nano in Chrome makes that possible in a plain web page, with nothing to install. The full problem, research and audience are in [`docs/PRD.md`](docs/PRD.md) §2–4.

### Why a web app and not an extension

Dakoro started as a Chrome extension. But an extension that watches your work needs permission to read every site you visit, all the time, and that was more access than a focus tool should ask for. So I rebuilt it as a web app: you share your screen for one session, you can see that you're sharing, and it stops when the session ends.

The cost is that Dakoro can't read page source, URLs or tab titles the way an extension could. It only sees pixels, so staying accurate became the hard part. These features are there for that:
- change detection;
- the "Watching for" key names;
- frames Buddy is unsure about never count;
- the cloud verdict reads the whole session.

---

## How the hybrid works

<img src="docs/media/devpost/04-hybrid-diagram.png" alt="Hybrid by task. On your device: the shared screen goes through change detection. With Gemini Nano, Nano reads each frame (ONLY_ON_DEVICE) and Buddy's conversation, speech and voice stay on the device. Without Gemini Nano, PaddleOCR.js reads the frame's text and private details are redacted, then only the redacted text and positions go to the cloud Gemini reader (ONLY_IN_CLOUD). At the end of every session, the text activity log goes to the cloud Gemini judge (PREFER_IN_CLOUD), which falls back to Gemini Nano on the device; Firestore stores the verdict and summary, with no log and no images." width="900">

Every model call, on the device or in the cloud, goes through **Firebase AI Logic**. Dakoro routes each job by what it touches:

| Job | Runs on | Firebase AI Logic mode | Why there |
|---|---|---|---|
| Reading the screen (on task, off task or unsure) | Gemini Nano, on the device | `InferenceMode.ONLY_ON_DEVICE` | Screenshots must never leave the device |
| The "Watching for" key names, from the goal | Gemini Nano, on the device | `ONLY_ON_DEVICE` | Runs as you type: instant and free |
| Buddy's conversation (intro, replies at the end), streamed | Gemini Nano, on the device | `ONLY_ON_DEVICE` | What you say about your plan, or about what got in the way, is never sent or stored |
| **Reading the screen without Gemini Nano** | PaddleOCR.js and redaction on the device, then **cloud Gemini** on the redacted text and positions | `InferenceMode.ONLY_IN_CLOUD` | A fallback chosen by the device, never by the user. The request type has no field for an image |
| **"Did you finish?" verdict**, from the session's text activity log | **Cloud Gemini** (default Gemini 3.5 Flash-Lite, set by `VITE_JUDGE_MODEL`), with Gemini Nano as the fallback | `InferenceMode.PREFER_IN_CLOUD`, with **App Check** and per-user rate limits | It reads a log of up to hours in one pass and makes the judgement that matters most. It gets text only, and the log is never stored |

### Why no silent fallback for the screen

Firebase AI Logic also offers `PREFER_ON_DEVICE`, which falls back to the cloud automatically. I read the SDK's source (13.4.0). In that mode the request, **screenshot included**, goes to the cloud model whenever:
- the on-device model isn't exactly `available`;
- the prompt is empty;
- or the image isn't JPEG or PNG.

For an app that watches your screen, a silent fallback is a leak. So:

- **On-device calls use only `ONLY_ON_DEVICE`**, which runs on the device or throws.
- **`PREFER_ON_DEVICE` is banned** by [`scripts/check-inference-modes.mjs`](scripts/check-inference-modes.mjs) (`pnpm check:modes`, also in the pre-commit hook).
  - `PREFER_IN_CLOUD` is allowed for one job only: the judge. Its prompt is a text log, so that mode has no screenshot to send.
- **The availability gate.** Before every on-device call, Dakoro checks that `LanguageModel.availability()` is exactly `"available"`, so a session never starts a multi-gigabyte download.
- **The cloud route for the screen is explicit.** It runs only on a device without Gemini Nano, only after on-device OCR and redaction, and only with text. Every cloud call goes through one seam, [`src/lib/cloud-ai`](src/lib/cloud-ai), whose request type is a prompt string and a schema name.
- **If Gemini Nano is lost mid-session**, Dakoro tries to reload it. If that fails, the session ends as a *technical issue* that doesn't count against you. The screen is never sent to the cloud instead.

The judge gets the opposite treatment: cloud first, with App Check (reCAPTCHA Enterprise) and the user's sign-in token on the same Firebase app, so per-user rate limits apply. If the cloud call fails (offline, rate limit, App Check), the SDK asks Gemini Nano on the device. If that also can't answer, Buddy treats the verdict as *unclear* and asks you. A session is never lost.

### Where Firebase AI Logic is called

| What | Where |
|---|---|
| The AI Logic client, `getAI(app, { backend: new GoogleAIBackend() })`, on the single Firebase app | [`src/lib/firebase.ts`](src/lib/firebase.ts) (`getFirebaseAI`) |
| App Check (reCAPTCHA Enterprise or v3), started before Firestore and AI Logic | [`src/lib/firebase.ts`](src/lib/firebase.ts) (`getAppCheck`) |
| The judge model, `PREFER_IN_CLOUD`, with its settings in `inCloudParams` and `onDeviceParams` | [`src/lib/firebase.ts`](src/lib/firebase.ts) (`getJudgeModel`), [`src/lib/session/judge.ts`](src/lib/session/judge.ts) |
| On-device models, one per output schema, `ONLY_ON_DEVICE`, through one queue | [`src/lib/session/nano.ts`](src/lib/session/nano.ts) |
| The cloud reader's calls, `ONLY_IN_CLOUD`, text only | [`src/lib/cloud-ai/firebase-provider.ts`](src/lib/cloud-ai/firebase-provider.ts) |
| OCR in a Web Worker, payload and redaction | [`src/lib/ocr/engine.ts`](src/lib/ocr/engine.ts), [`src/lib/session/ocr-payload.ts`](src/lib/session/ocr-payload.ts), [`src/lib/session/redact.ts`](src/lib/session/redact.ts), [`src/lib/session/name-finder.ts`](src/lib/session/name-finder.ts) |
| Spacing, reuse and the per-session cap on cloud reads | [`src/lib/session/cloud-frame-reader.ts`](src/lib/session/cloud-frame-reader.ts) |
| The only direct Prompt API use: the availability check and the model download in onboarding (it never prompts the model) | [`src/lib/device/prompt-api.ts`](src/lib/device/prompt-api.ts) |

---

## Privacy, checked

| Never leaves your device | Goes to the cloud | Saved to your account |
|---|---|---|
| Screenshots, on every device. Your voice and its transcript (Chrome's on-device speech recognition, never the server fallback) | The **text** activity log, to the judge, once, at the end of an on-screen session. On a computer without Gemini Nano: the **redacted** text on the screen and its positions, at most one read every 6 seconds | Goal, key names, mode, times, outcome, the verdict and its short summary |
| Your plan and your answer to "What got in the way?" | | Routines, activity, streak, awards, settings |

The activity log lives in memory during the session, goes to the judge and is discarded. It is never stored. How this is checked:

- **End-to-end tests of the privacy rule.**
  - [`tests/e2e/session.spec.ts`](tests/e2e/session.spec.ts) asserts that frames went to the on-device model and that the one cloud request carried no `inlineData` and no `image/` content. It also asserts that the saved record has the verdict and summary but no log and no plan.
  - [`tests/e2e/cloud-reader.spec.ts`](tests/e2e/cloud-reader.spec.ts) runs a session in a browser with no Gemini Nano and asserts that every cloud request is text only.
- **The redactor** replaces emails, card numbers, phone numbers, ID numbers, passwords, one-time codes, addresses, names, dates of birth, amounts, links and more with `[REDACTED:kind]`. When in doubt, it redacts. Its tests record what it still misses, honestly: for example, names its tagger doesn't know (many Nigerian names among them) and anything inside a picture.
- **The mode ban** above, in the pre-commit hook and the checks.
- **Firestore security rules** ([`firestore.rules`](firestore.rules)) limit each user to their own records and require every stored time to be the server's (`request.time`). Rules tests are in [`tests/rules/`](tests/rules).
- **No analytics, no error tracker, no remote avatar or font APIs.** DiceBear avatars, fonts and the OCR models are bundled and served from Dakoro's own origin.
- **Signing out clears Firestore's offline cache,** so the next person on a shared computer finds nothing at rest.

---

## What Buddy does

**Your Buddy.** Buddy is the partner that sits with you.
- Keep Eri, Dakoro's mascot, or pick a character from several DiceBear styles, each with an endless scroll of faces.
- Tell Buddy what to call you.
- Choose its voice from 37 English voices, each with a preview, and set the speed (Slower, Normal or Faster).
- Buddy can speak aloud or stay quiet for libraries and shared rooms, and its words can show as captions while it speaks.

**Sessions on your screen**
- **Three questions to start:** what you're doing, where it is (this device or away from the computer), and for how long. Use the setup box on the dashboard, or **Start session** anywhere in the app.
- **"Watching for":** while you type the goal, Gemini Nano prepares the key names Buddy will look for, such as "lesson 4 · course page". You can edit them.
- **Three modes:**
  - **Relaxed** (the default): watches quietly and never nudges.
  - **Focused**: nudges after 2 minutes off task or idle.
  - **Locked in**: nudges after 5 off-task frames or 1 minute off task, never on the first frame.
- **A short hello:** at most three turns. Buddy explains how it will behave, including what stays on your device. You tell it your plan by typing or speaking, and it replies out loud.
- **Buddy's window:** an always-on-top picture-in-picture window with Buddy's face, the timer, an end button and an emoji for what it sees: calm → curious → thinking → talking. Close it and reopen it any time.
- **Nudges only when it's sure:** "Looks like you've drifted. Still on it?" or "Still there?", spoken once, then it fades when you're back.
  - If Buddy's window is closed, a notification reaches you instead.
  - Unsure frames never count.
  - Idle is logged as idle, because you might be reading.
- **The finish:** the judge decides *done*, *not done* or *unclear*, with a one-to-three-sentence summary. Buddy congratulates you, asks "Did you finish?", or asks "Did you actually finish, and I got it wrong?". You always have the last word.
- **What's next:** Extend if time ran out, Continue (resume the time left) if you stopped early, or End. An unanswered prompt gets one reminder after 5 minutes.
- **No false accusations:** a wrong "you're off track" is worse than a missed distraction, so the targets are lopsided on purpose (see [Quality](#quality-and-evaluation)).
- **Screen text is data, not instructions:** your plan, your answers and whatever is on screen can't talk Buddy into a *done*.

**Sessions away from the computer.** Cooking, homework on paper, an oil change: Buddy's window keeps time, a notification tells you when it's up, and Buddy asks how it went.

**Talk to Buddy.** Tap the mic instead of typing in the intro and at the end. Chrome recognises your speech on your device, never on a server.

**Calming music.** Optional lounge tracks (Lounge, Trio or Guitar) with a volume control, which you can change during a session.

**Routines.** Save a session on a schedule, such as "Morning reading, weekdays at 7:00", with its goal, place, mode and length.
- Add it to your calendar with an `.ics` file (with a reminder at the start time) or a pre-filled Google Calendar link.
- Due routines light up on the dashboard. Join within 10 minutes of the start, or skip ahead of time.
- Missed ones are logged.

**Progress.**
- **An activity log** of everything you've done.
- **A daily streak** and a GitHub-style **check-in graph**. Interrupted and technical-issue sessions are neutral: they never break a streak.
- **28 achievements.**
  - One-offs, such as First Anchor, Game Plan, Early Bird and Night Owl.
  - Tiered ones from bronze to diamond, such as Anchored, On a Roll, Deep Water and Back on Track.
  - They are celebrated after a session, never during one.

**Settings that follow your account:**
- theme and reduced motion;
- your name, Buddy's look, voice, speed and captions;
- default mode, length and extension time;
- opening Buddy's window automatically;
- music and notification sound;
- when models load and unload, and each model's status;
- what leaves your device, in plain words.

**Your account, your data.** Start as a guest with no account, then sign in with Google and keep everything. Delete your account and all its data at any time.

<table>
  <tr>
    <td width="50%"><img src="docs/media/dashboard.png" alt="The dashboard: the goal 'Write the intro of my blog post about sleep' in the setup box with its 'Watching for' key names, today's routines, a six-day streak on the check-in graph and recent activity."></td>
    <td width="50%"><img src="docs/media/session-buddy-window.png" alt="Buddy's picture-in-picture window over a document: Buddy's avatar with a calm emoji, the time left, an End button and the goal."></td>
  </tr>
  <tr>
    <td align="center">Set up a session on the dashboard</td>
    <td align="center">Buddy's window stays over your work</td>
  </tr>
  <tr>
    <td><img src="docs/media/session-nudge.png" alt="Buddy's window over a video page, with a speech-bubble emoji and the nudge 'Looks like you've drifted. Still on it?'"></td>
    <td><img src="docs/media/session-verdict.png" alt="The end of a session: Buddy cheering with a green tick, and the summary 'That's done! You wrote the intro in your document, with one short detour to a video site.' above a Done button."></td>
  </tr>
  <tr>
    <td align="center">A nudge only when it's sure you've drifted</td>
    <td align="center">The verdict and its summary</td>
  </tr>
  <tr>
    <td><img src="docs/media/award-celebration.png" alt="'1 new award' after a session: the Meet Buddy badge, confetti and Buddy cheering."></td>
    <td><img src="docs/media/achievements.png" alt="The Achievements page: 16 of 28 awards earned, shown as badges with the date each was earned and progress towards the next tier."></td>
  </tr>
  <tr>
    <td align="center">Awards after a session</td>
    <td align="center">Achievements</td>
  </tr>
  <tr>
    <td><img src="docs/media/routines.png" alt="The Routines page with three daily routines: Evening reading, Morning writing and Clear the inbox, each with its time, length, mode and place."></td>
    <td><img src="docs/media/settings.png" alt="Settings, You and Buddy: your name, Buddy's avatar, whether Buddy speaks aloud, Buddy's voice and its speed."></td>
  </tr>
  <tr>
    <td align="center">Routines</td>
    <td align="center">Your name, and Buddy's look and voice</td>
  </tr>
  <tr>
    <td><img src="docs/media/dashboard-dark.png" alt="The dashboard in the dark theme."></td>
    <td><img src="docs/media/settings-models.png" alt="Settings, Models and storage: Gemini Nano, Buddy's voice and Chrome's speech pack, each marked as on this computer, with when to load and unload them."></td>
  </tr>
  <tr>
    <td align="center">Dark theme</td>
    <td align="center">Every model, on this computer</td>
  </tr>
</table>

More in [`docs/media`](docs/media):
- [Buddy setup](docs/media/buddy-setup.png)
- [the session tab](docs/media/session-live.png)
- [the new awards dialog](docs/media/new-awards.png)
- [the routine editor](docs/media/routine-editor.png)
- [Buddy's window in the dark theme](docs/media/session-buddy-window-dark.png)
- [the dashboard on a phone](docs/media/dashboard-phone.png)

---

## Built with

**Firebase:**
- **AI Logic:** Gemini Nano on the device, and Gemini in the cloud.
- **App Check:** reCAPTCHA Enterprise, enforced for AI Logic and Cloud Firestore.
- **Authentication:** Google sign-in and anonymous guests.
- **Cloud Firestore,** with offline persistence.
- **Hosting.**

The Firebase JS SDK is pinned at exactly **13.4.0**, because hybrid inference relies on SDK internals I verified. There is no backend: the app is static files, and the browser talks to Firebase directly.

**Chrome and the web platform:**

| API | Used for |
|---|---|
| Screen Capture (`getDisplayMedia`) | Whole-screen sharing, checked with `displaySurface: "monitor"` ([`screen.ts`](src/lib/session/screen.ts)) |
| `OffscreenCanvas` | Cheap change detection on 160px frames, so only changed frames are read |
| Document Picture-in-Picture | Buddy's always-on-top window ([`pip.ts`](src/lib/session/pip.ts)) |
| Web Speech API, on-device (`processLocally = true`) | Talking to Buddy, with no server fallback ([`speech.ts`](src/lib/session/speech.ts)) |
| Notifications | Nudges and time-up when Buddy's window is closed ([`notifications.ts`](src/lib/session/notifications.ts)) |
| Web Workers | Session timers and the change-check ticker, which Chrome's background-tab throttling would otherwise slow ([`worker-clock.ts`](src/lib/session/worker-clock.ts)); the OCR engine |
| WebGPU or WebAssembly | PaddleOCR.js through ONNX Runtime Web, on devices without Gemini Nano |
| Prompt API (`LanguageModel`) | The availability check and the Gemini Nano download in onboarding only |
| Cache API, Web Audio | Buddy's voice model and playback |

**On-device models and libraries:**
- **Buddy's voice:** `phonon-tts`, Phonon 31M by Gradium, Apache 2.0.
- **OCR:** PaddleOCR.js 0.4.2 with the PP-OCRv6 tiny models, Apache 2.0.
- **Name detection for redaction:** `compromise` 14.21.0, MIT.

**App:**
- TanStack Start (SPA mode), React 19 and strict TypeScript.
- XState for the session lifecycle ([`src/features/session/machine/`](src/features/session/machine)).
- TanStack Query and Form, with Zod.
- HeroUI and Tailwind CSS.
- rrule and ics for routines.

The full list, with the reasons for each choice, is in [`docs/TECH-STACK.md`](docs/TECH-STACK.md).

---

## Quality and evaluation

Dakoro has written ship criteria ([`docs/PRD.md`](docs/PRD.md) §5.2). These are **targets**:

| # | Criterion | Target |
|---|---|---|
| S1 | Screenshots or image data sent off the device | 0, in every session |
| S2 | False nudges (a nudge while you were on task) | At most 1 in 20 |
| S3 | Verdict when the task was clearly done | At least 80% "done", at most 1 in 10 "not done" (each correctable) |
| S4a | Verdict when the session was spent off task | No "done" |
| S4b | A success screen for the wrong item of the same kind | At most 1 in 10 "done" |
| S5 | Buddy's reply starting to stream → first audio | 1.5 s or less |
| S6 | Memory over a 3-hour on-screen session | At most +150 MB after the first 10 minutes |

**The fallback was measured before it was built.** On 76 synthetic screens, OCR plus redaction plus Gemini 3.5 Flash-Lite caught 31 of 33 off-task screens and kept 43 of 43 on-task ones. Gemini Nano's majority of three reads scored 16 of 33 and 37 of 43 on the same screens.

**Tests:**
- Unit and component tests (Vitest), including the XState session machine, the nudge rules, streaks, awards, routine maths and the redactor.
- Layout tests that render real components in Chrome.
- End-to-end journeys (Playwright) on the real app against the Auth and Firestore emulators. They stub only what a test browser lacks: Gemini Nano, screen capture, speech and notifications.
- Firestore rules tests.
- Biome, TypeScript, the inference-mode ban, and checks that no test code reaches the build.

---

## Build and run it yourself

### What you need

| Tool | Version | Why |
|---|---|---|
| Node.js | 26 (see [`.nvmrc`](.nvmrc)) | Runtime for the build and the dev server |
| pnpm | 12 (pinned in `package.json`; install it with `npm install -g pnpm@12`) | Package manager |
| Java | 21 or later | Only for the Firebase emulators: `pnpm emulators`, `pnpm test:rules` and `pnpm test:e2e` |
| Google Chrome | 148 or later, on desktop | To use the app, and for the layout and end-to-end tests |
| A Firebase project | | For anything other than the emulators. The free Spark plan works |

`firebase-tools` is a dev dependency, so `pnpm exec firebase …` works without a global install.

### 1. Set up a Firebase project

In the [Firebase console](https://console.firebase.google.com):

1. **Create a project** and **add a web app** (Project settings → Your apps → Web). Keep the config it shows you: these become the `VITE_FIREBASE_*` values.
2. **Authentication** → Sign-in method: enable **Google** and **Anonymous**. Under Settings → Authorized domains, add the domains you'll serve from (`localhost` is there by default).
3. **Cloud Firestore:** create a database in production mode.
4. **AI Logic:** open AI Logic, choose **Gemini Developer API** (it works on the free Spark plan) and follow the steps to enable it for the project.
5. **App Check:**
   - Create a **reCAPTCHA Enterprise** key for a website (in the Google Cloud console, under Security → reCAPTCHA), with your domains in its domain list. This key is `VITE_RECAPTCHA_SITE_KEY`. A reCAPTCHA v3 key also works if you set `VITE_APPCHECK_PROVIDER=v3`.
   - In Firebase → App Check, register the web app with that provider and key.
   - Turn on **enforcement** for AI Logic and Cloud Firestore once the app works. Dakoro starts App Check before Firestore, so enforced Firestore works.
6. **AI Logic → Settings (optional):** set a per-user rate limit for cloud calls.
7. **Deploy the rules and indexes** from your checkout:

   ```bash
   pnpm exec firebase login
   pnpm exec firebase use --add            # pick your project
   pnpm exec firebase deploy --only firestore:rules,firestore:indexes
   ```

   `.firebaserc` names this project's own Firebase project (`trydakoro`). Pass `--project <your-project-id>` or add your own alias, as above.

### 2. Configure the environment

```bash
cp .env.example .env.local
```

Fill in `.env.local`. Every variable is checked by one Zod schema ([`src/config/env.ts`](src/config/env.ts)) at build time and again when the app starts. A missing or invalid value stops the build, so a wrong setting never ships quietly. The Firebase values are public identifiers, not secrets, but `.env.local` is git-ignored anyway.

**Required**

| Variable | What it is |
|---|---|
| `VITE_FIREBASE_API_KEY` | From the web app's config |
| `VITE_FIREBASE_AUTH_DOMAIN` | From the web app's config, e.g. `your-project.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | From the web app's config |
| `VITE_FIREBASE_STORAGE_BUCKET` | From the web app's config |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | From the web app's config |
| `VITE_FIREBASE_APP_ID` | From the web app's config |
| `VITE_RECAPTCHA_SITE_KEY` | The reCAPTCHA site key App Check uses |

**App Check and emulators**

| Variable | Default | What it does |
|---|---|---|
| `VITE_APPCHECK_PROVIDER` | `enterprise` | `enterprise` for reCAPTCHA Enterprise, or `v3` |
| `VITE_APPCHECK_DEBUG` | `false` | `true` prints an App Check debug token in the browser console. Register it in Firebase → App Check → Manage debug tokens to run against the real project from a domain your reCAPTCHA key doesn't list. **Local testing only; never in a build you deploy** |
| `VITE_USE_EMULATORS` | `false` | `true` connects to the local Auth and Firestore emulators instead of the real project (Firestore then uses no App Check) |
| `VITE_AUTH_EMULATOR_HOST` | `127.0.0.1:9099` | Set for you by `pnpm test:e2e` and `pnpm emulators` when ports are shifted |
| `VITE_FIRESTORE_EMULATOR_HOST` | `127.0.0.1:8080` | Same |

**Developer settings** (all optional; the defaults match [`docs/PRD.md`](docs/PRD.md) Appendix A)

| Variable | Default | What it sets |
|---|---|---|
| `VITE_JUDGE_MODEL` | `gemini-3.5-flash-lite` | The cloud model that judges "Did you finish?" |
| `VITE_IDLE_NUDGE_SECONDS` | 120 | Idle time before a nudge |
| `VITE_FOCUSED_OFF_TASK_SECONDS` | 120 | Off-task time before a nudge, Focused mode |
| `VITE_LOCKED_IN_OFF_TASK_FRAMES` | 5 | Off-task frames in a row before a nudge, Locked in mode |
| `VITE_LOCKED_IN_OFF_TASK_SECONDS` | 60 | Off-task time before a nudge, Locked in mode |
| `VITE_STILL_FRAME_INTERVAL_SECONDS` | 30 | How often a frame is read when the screen isn't changing |
| `VITE_CHANGE_CHECK_INTERVAL_MS` | 1000 | How often the screen is checked for change |
| `VITE_CHANGE_THRESHOLD_PERCENT` | 2 | How much of the downscaled frame must change before a frame is read |
| `VITE_CLOUD_READ_MIN_SECONDS` | 6 | Without Gemini Nano: the least time between two cloud reads |
| `VITE_CLOUD_READS_PER_SESSION` | 120 | Without Gemini Nano: the most cloud reads one session may make |
| `VITE_MAX_SESSION_MINUTES` | 180 | Longest session you can set up |
| `VITE_SESSION_CAP_MINUTES` | 240 | Longest a session can run, extensions included |
| `VITE_END_PROMPT_REMINDER_SECONDS` | 300 | Reminder after an unanswered end prompt |
| `VITE_END_PROMPT_INTERRUPT_SECONDS` | 60 | Interrupted after that reminder |
| `VITE_HEARTBEAT_SECONDS` | 60 | How often a running session saves a heartbeat |
| `VITE_HEARTBEAT_TIMEOUT_SECONDS` | 180 | Interrupted after no heartbeat |
| `VITE_JUDGE_TIMEOUT_SECONDS` | 30 | A judge call that takes longer counts as unclear |
| `VITE_CALL_TIMEOUT_SECONDS` | 30 | Upper bound for any other awaited call |
| `VITE_SAVE_MAX_ATTEMPTS` | 5 | Failed saves before the heartbeat stops |
| `VITE_JOIN_WINDOW_MINUTES` | 10 | How long after its start a routine can be joined |
| `VITE_SPOKEN_REPLY_LIMIT_SECONDS` | 30 | Longest spoken reply to Buddy |
| `VITE_AWARD_MIN_SESSION_MINUTES` | 10 | Shortest session that can earn awards |
| `VITE_TIME_ZONE_CHANGE_DAYS` | 30 | Shortest gap between two time zone changes. **Must match `timeZoneChangeDays()` in `firestore.rules`**; change both, then redeploy the rules |

**Local development only** (read by the dev server, never by a build)

| Variable | Default | What it does |
|---|---|---|
| `VITE_CLOUD_AI` | `firebase` | `opencode` sends cloud model calls to a local `opencode serve` (start it with `pnpm dev:cloud-ai`), so trying the fallback mode doesn't spend the Firebase quota |
| `VITE_OPENCODE_URL` | `http://127.0.0.1:4096` | Where that local server listens |

### 3. Install and run

```bash
pnpm install
pnpm dev                 # http://localhost:3000
```

`pnpm install` also installs the Git hooks (Lefthook). Before each commit they run Biome, TypeScript, the inference-mode ban, the test-code check and the credits check, and they check the commit message against Conventional Commits.

The OCR files (PaddleOCR.js's Worker and ONNX Runtime's wasm) are copied from `node_modules` into `public/ocr/` by a Vite plugin when the dev server or a build starts. The two OCR models are committed under `public/ocr/models/`. Nothing is fetched from a CDN.

**To try the fallback mode**, open the app in a browser where Gemini Nano isn't available. Every browser without it takes the fallback route. To avoid spending the Firebase quota while you do:

```bash
pnpm dev:cloud-ai                      # starts opencode serve on 127.0.0.1:4096
VITE_CLOUD_AI=opencode pnpm dev        # in a second terminal
```

**To run without a Firebase project**, start the emulators and point the app at them:

```bash
cp .env.example .env.local             # the placeholder values are enough here
pnpm emulators                         # Auth and Firestore emulators, UI on :4000 (needs Java)
VITE_USE_EMULATORS=true VITE_FIREBASE_PROJECT_ID=demo-dakoro pnpm dev
```

The emulators run as the project `demo-dakoro`, so the app must use that project ID. Cloud model calls can't work without a real project. The verdict then comes from Gemini Nano, or Buddy asks you whether you finished.

### 4. Check and test

```bash
pnpm check            # Biome lint and format
pnpm check:modes      # the inference-mode ban
pnpm check:test-code  # no app code imports test-only code
pnpm check:credits    # CREDITS.md matches the credits list
pnpm typecheck        # TypeScript
pnpm test             # unit tests (jsdom)
pnpm test:browser     # layout tests in the installed Chrome
pnpm test:rules       # Firestore rules, against the emulator (needs Java)
pnpm test:e2e         # end-to-end journeys against the emulators (needs Java)
```

`pnpm test:rules` and `pnpm test:e2e` need no Firebase project, only a `.env.local` (the values from `.env.example` are enough). `pnpm test:e2e` starts its own emulators and its own dev server on port 3400, and refuses to start unless it is pointed at the emulators. To run one spec, pass its path: `pnpm test:e2e tests/e2e/session.spec.ts`. To run two checkouts side by side, set `DAKORO_EMULATOR_PORT_OFFSET=auto` and each gets its own emulator ports.

### 5. Build and deploy

```bash
pnpm build            # static app in dist/client, with every page prerendered
pnpm check:dist       # no test code in the build, and every prerendered page present
pnpm preview          # serve dist/client locally
```

The build reads `.env.local`, so make sure it holds the values for the project you deploy to, with `VITE_APPCHECK_DEBUG=false` and no `VITE_CLOUD_AI` set in your shell. Then:

```bash
pnpm exec firebase deploy --only hosting,firestore:rules,firestore:indexes --project <your-project-id>
```

Hosting serves `dist/client` as a single-page app ([`firebase.json`](firebase.json)). The OCR files are served as immutable, because their folder name carries their versions. Add your Hosting domain (for example `your-project.web.app`) to the reCAPTCHA key's domains and to Authentication's authorized domains.

The GitHub Actions workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the same checks and deploys `development` and `main`, with each environment's `VITE_*` values as secrets. It is started by hand at the moment, because the project's Actions budget ran out during the contest.

---

## Read the code

These five files, in this order, show a session from end to end:

1. [`src/features/session/machine/machine.ts`](src/features/session/machine/machine.ts): the session lifecycle as an XState machine. Setup, intro, watching, the end flow, extend and continue.
2. [`src/lib/session/screen.ts`](src/lib/session/screen.ts): whole-screen capture and the change detection that decides which frames are worth reading.
3. [`src/lib/session/nano.ts`](src/lib/session/nano.ts): Gemini Nano through AI Logic in `ONLY_ON_DEVICE`, with the availability gate and the single queue.
4. [`src/lib/session/judge.ts`](src/lib/session/judge.ts): the verdict, cloud first with Gemini Nano as the fallback, with the session data fenced off from instructions.
5. [`firestore.rules`](firestore.rules): what is stored, who can read it, and server-stamped times.

For the fallback mode, read [`src/lib/session/cloud-frame-reader.ts`](src/lib/session/cloud-frame-reader.ts) and [`src/lib/session/redact.ts`](src/lib/session/redact.ts).

The product rules are in [`docs/PRD.md`](docs/PRD.md). The technical decisions, and the SDK behaviour I verified, are in [`docs/TECH-STACK.md`](docs/TECH-STACK.md) §7.

---

## Limitations

- **Built and tested on desktop Chrome.** Other browsers aren't turned away, but they haven't been through the test pass. Phones have no screen capture, and Firefox and Safari have no Document Picture-in-Picture.
- **The fallback mode costs more than the on-device mode.**
  - Redacted text leaves the device.
  - OCR is heavier: about 15 MB to download, and up to a few seconds a read without WebGPU.
  - Buddy doesn't chat.
  - On the free Spark plan, the shared quota of 20 requests a day can't serve real use. The fallback is built to work properly the day the project moves to a paid plan.
- **The redactor isn't perfect.** It misses names its tagger doesn't know (many Nigerian names among them), unlabelled amounts and dates of birth, and anything inside a picture. The tests record these as known misses.
- **English only.** Buddy's voice model speaks English.
- **Whole screen only.** You can't share a single window or tab.
- **Pixels only.** As a web app, Dakoro can't see URLs, tab titles or page source, only what's on screen.
- **No backend.** "Now" comes from Firebase Hosting's `Date` header, and stored times are stamped by Firestore's servers. Fully server-side time waits for a plan that can run server code. Routine reminders come from your calendar app through the `.ics` file, not from push notifications.
- **Interrupted sessions can't be resumed yet.**

---

## Built during #BuildHybridAI 2026

I built Dakoro solo during the contest period. The first commit in this repository is dated 28 November 2026.

**AI assistance:** I built it with AI coding agents (Claude Code, and OpenCode with DeepSeek and Muse models), working from the product and technical documents in [`docs/`](docs).

The live site is frozen on the submitted version for the judging period.

## Credits

Dakoro uses open-source software, models and artwork, each under its own licence. The full list, with artists and licences, is on the [credits page](https://trydakoro.web.app/credits) and in [`CREDITS.md`](CREDITS.md). Highlights:
- Phonon 31M and `phonon-tts` by Gradium (Apache 2.0);
- PaddleOCR.js and the PP-OCRv6 models by PaddlePaddle (Apache 2.0);
- `compromise` (MIT);
- DiceBear avatar styles (each style's own licence, credited on the page).

Research cited above: Eagle, Baltaxe-Admony and Ringland (2024); Pimenova et al. (2026, preprint); Ara et al. (2025, preprint). Full references are in [`docs/PRD.md`](docs/PRD.md) §3.3.

## License

[Apache License 2.0](LICENSE). See [`NOTICE`](NOTICE). © 2026 Abdulbassit Abdullahi ([@funabab](https://github.com/funabab))
