# Project instructions

## Source documents

- `docs/PRD.md` is the source of truth for what the product does and why.
- `docs/TECH-STACK.md` is the source of truth for technologies, versions and implementation rules.
- When a decision changes, update the document it belongs in, with the reason next to it. Product rules go in the PRD; implementation detail goes in the tech stack.

## Commands

- `pnpm install`: install dependencies (Node 26, pnpm 12).
- `pnpm dev`: start the app at http://localhost:3000. Needs `.env.local` (copy `.env.example`).
- `pnpm dev:cloud-ai`: local development only. Starts `opencode serve` on this machine as a stand-in for the cloud model, so trying the cloud reader (devices without Gemini Nano) doesn't spend the Firebase quota. Then run the dev server with `VITE_CLOUD_AI=opencode` (for example `VITE_CLOUD_AI=opencode pnpm dev`). A build never uses it. See `docs/TECH-STACK.md` 7.5.
- `pnpm build`: build the static app into `dist/client`.
- `pnpm check`, `pnpm check:modes`, `pnpm check:test-code`, `pnpm typecheck`: Biome, the banned inference-mode check, the check that no app code imports test-only code, and TypeScript.
- `pnpm credits:md`: rewrite `CREDITS.md` from the credits list (`src/features/legal/credits.ts`) after changing it. `pnpm check:credits` fails when the two differ.
- `pnpm check:dist`: after a build, checks that no test code is in `dist/client` and that every prerendered page is.
- `pnpm test`: unit tests (jsdom). `pnpm test:browser`: layout tests, which render real components in the installed Chrome. `pnpm test:rules`: Firestore rules tests against the emulator (needs Java). `pnpm test:e2e`: end-to-end tests in the installed Chrome. CI is paused (see "CI is paused" below), so the full suite runs locally, once, before a pull request is opened or merged; while working, run only the spec you touched (for example `pnpm test:e2e tests/e2e/session.spec.ts`). Needs Java, free emulator ports and starts its own dev server on port 3400.

`pnpm test:rules`, `pnpm test:e2e` and `pnpm emulators` use the ports above unless `DAKORO_EMULATOR_PORT_OFFSET` is set: a multiple of 1000 shifts every emulator port by that much (the e2e dev server moves to 3700 plus the offset), and `auto` derives a stable offset from the worktree path. This lets parallel worktrees run their own emulators; leave it unset for today's ports. Pass Playwright flags through when reproducing a CI failure, for example `DAKORO_EMULATOR_PORT_OFFSET=3000 pnpm test:e2e tests/e2e/session.spec.ts`.

## CI is paused

Since 2026-11-30 the GitHub Actions budget is used up, so `.github/workflows/ci.yml` starts only by hand (`workflow_dispatch`). No pull request or push runs a check or deploys anything.

- Before opening or merging a pull request, run the full checks locally and put the results in the pull request: `pnpm check`, `pnpm check:modes`, `pnpm check:test-code`, `pnpm check:credits`, `pnpm typecheck`, `pnpm test`, `pnpm test:browser`, `pnpm test:rules`, `pnpm test:e2e` (the whole suite), `pnpm build`, `pnpm check:dist`.
- Deploys are done by hand, by the owner only. The steps are in `docs/TECH-STACK.md` 12, "Deploys". Agents never deploy.

## Where code lives

`docs/TECH-STACK.md` 3.1 is the full table. In short:

- `src/routes/`: thin route files only. A route names its path and renders one component from a feature.
- `src/features/<feature>/`: a screen's components, hooks, styles and tests together (`dashboard`, `session`, `settings`, …; `shell` holds the app gate and frame).
- `src/shared/`: what several features use (`InfoTip`, `SegmentedControl`, `Emoji`, Buddy's avatar, hooks).
- `src/lib/`: the engines with no UI (Firebase, device, models, session, routines, progress, trusted time, the on-device text reader in `ocr/`, the cloud model seam in `cloud-ai/`).
- `src/design-system/`: tokens and theme only. `src/styles/`: the three entry stylesheets.
- `tests/e2e/`, `tests/rules/`, `tests/support/`: end-to-end journeys, rules tests, shared test helpers.

## Tests

- A unit test (`*.test.ts(x)`) sits beside the code it tests.
- The app has no fakes, test switches or test-only branches. Code that exists only for tests lives under `tests/` and app code must never import it.
- End-to-end specs are user journeys on the real app against the emulators. They stub only what a test browser lacks (Gemini Nano, screen capture, speech, notifications) and the few requests that leave the machine, in `tests/e2e/support/`.
- Every cloud model call goes through `src/lib/cloud-ai` (text only; no image can be put in a request). A `*.dev.ts` module is dev-only: nothing may import it except the one dynamic import in `src/lib/cloud-ai/index.ts`.
- A layout rule (alignment, wrapping, nothing jumping, no sideways scroll) is a `*.browser.test.tsx` component test, never an end-to-end spec.

## Branches

- Work on the `development` branch. While CI is paused a push to `development` deploys nothing; when CI is back, it deploys to the development environment after the checks pass.
- `main` is production. It is protected: changes reach it only through a pull request from `development`. While CI is paused, that pull request carries the results of the full local checks instead of a CI run, and merging deploys nothing: the owner deploys by hand.
- Never push directly to `main`.

## Commits

Every commit follows [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/), with a clear title and a body that explains the change.

```
<type>(<optional scope>): <title>

<body: what changed and why, wrapped at 72 characters>

<optional footer: BREAKING CHANGE: …, Refs: #123>
```

**Title**
- `type` is one of: `feat` (new behaviour), `fix` (bug fix), `docs`, `style` (formatting only), `refactor` (no behaviour change), `perf`, `test`, `build` (dependencies, build setup), `ci`, `chore` (anything else that doesn't touch app code), `revert`.
- `scope` is the area changed, in lowercase: for example `session`, `onboarding`, `routines`, `awards`, `settings`, `auth`, `nano`, `judge`, `voice`, `firestore`, `prd`, `tech-stack`.
- Imperative mood, lowercase after the colon, no full stop, at most 72 characters: `feat(session): add continue after ending early`.
- A breaking change adds `!` after the type or scope (`feat(session)!: …`) and a `BREAKING CHANGE:` footer.

**Body**
- Required for every commit except trivial ones (typo fixes, formatting).
- Say what changed and why, not how the code works line by line. Mention the PRD or tech stack section when the change implements or alters one.
- Separate it from the title with a blank line, and wrap lines at 72 characters.

**Scope of a commit**
- One logical change per commit. Don't mix a refactor with a feature, or formatting with a fix.

Example:

```
feat(session): resume remaining time with continue

When a session ends early and is not completed, Buddy now offers
Continue, which resumes the time that was left instead of asking for
a new amount. On-screen sessions ask for the whole screen again before
resuming. Implements PRD 9.7, "The next step".
```
