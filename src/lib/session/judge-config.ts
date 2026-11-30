/**
 * How the cloud judge is asked to answer (PRD 9.7): the same every time.
 *
 * The review saw two different verdicts ("unclear", then "not-done") for the
 * same log on two calls a second apart. A verdict decides whether a session
 * counts as completed, so it must not depend on the luck of the draw. With
 * temperature 0 the model always takes its most likely next token; `topK` 1
 * and a low `topP` say the same thing twice over, for models that do not
 * treat 0 as greedy; one candidate, because only one is ever read. The SDK
 * exposes no seed, so this is as far as it goes: the service still does not
 * promise identical output, and the prompt's tie-break rule (when two
 * verdicts both seem to fit, answer "unclear") covers what is left.
 *
 * With a hybrid `mode` set, the SDK ignores a top-level `generationConfig`:
 * this goes in `inCloudParams`, next to the model (TECH-STACK 7).
 *
 * It lives in its own file so whatever makes the judge's cloud call can use
 * it without pulling in the rest of the judge.
 */
export const JUDGE_GENERATION_CONFIG = {
  temperature: 0,
  topP: 0.1,
  topK: 1,
  candidateCount: 1,
} as const;
