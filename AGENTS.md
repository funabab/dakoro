# Project instructions

## Source documents

- `docs/PRD.md` is the source of truth for what the product does and why.
- `docs/TECH-STACK.md` is the source of truth for technologies, versions and implementation rules.
- When a decision changes, update the document it belongs in, with the reason next to it. Product rules go in the PRD; implementation detail goes in the tech stack.

## Commands

- `pnpm install`: install dependencies (Node 26, pnpm 12).
- `pnpm dev`: start the app at http://localhost:3000. Needs `.env.local` (copy `.env.example`).
- `pnpm build`: build the static app into `dist/client`.
- `pnpm check`, `pnpm check:modes`, `pnpm typecheck`: Biome, the banned inference-mode check, and TypeScript.
- `pnpm test`: unit tests. `pnpm test:rules`: Firestore rules tests against the emulator (needs Java). `pnpm test:e2e`: end-to-end tests in the installed Chrome; the full suite runs in CI, so locally run only the tag for your area (for example `pnpm test:e2e --grep @session`), never the whole suite. Needs Java, free emulator ports and starts its own dev server on port 3400.

`pnpm test:rules`, `pnpm test:e2e` and `pnpm emulators` use the ports above unless `DAKORO_EMULATOR_PORT_OFFSET` is set: a multiple of 1000 shifts every emulator port by that much (the e2e dev server moves to 3700 plus the offset), and `auto` derives a stable offset from the worktree path. This lets parallel worktrees run their own emulators; leave it unset for today's ports. Pass Playwright flags through, for example `DAKORO_EMULATOR_PORT_OFFSET=3000 pnpm test:e2e --grep @session`.

## Branches

- Work on the `development` branch. A push to `development` deploys to the development environment after CI passes.
- `main` is production. It is protected: changes reach it only through a pull request from `development` that passes CI, and merging deploys to production.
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
