import { Alert, Button, Link } from "@heroui/react";
import { OnboardingFrame } from "./OnboardingFrame";
import type { PromptApiStatus } from "./steps";

/**
 * PRD 9.1 step 1. It only appears when the check fails: an unsupported browser
 * gets setup instructions with Google's guide, and a device that can't run
 * Gemini Nano gets Chrome's reasons and a retry, never the instructions.
 */
export function PromptApiStep({
  status,
  onRetry,
}: {
  status: PromptApiStatus;
  onRetry: () => void;
}) {
  if (status.kind === "ok") return null;

  const cannotRun = status.kind === "cannot-run";

  return (
    <OnboardingFrame>
      <section aria-labelledby="prompt-api-title" className="app-screen app-screen--narrow">
        <div className="grid gap-3">
          <h1 className="font-display text-h1 font-bold" id="prompt-api-title" tabIndex={-1}>
            {cannotRun ? "This device can't run Gemini Nano" : "This browser can't run Dakoro yet"}
          </h1>
          {cannotRun ? (
            <p className="text-body-l text-muted">
              Chrome has the Prompt API, but it reports that the on-device model can&apos;t run
              here.
            </p>
          ) : (
            <p className="text-body-l text-muted">
              Dakoro needs Chrome&apos;s built-in AI, the Prompt API. Turn it on in Chrome, or open
              Dakoro in the latest Chrome on a computer.
            </p>
          )}
        </div>

        {cannotRun ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>What Chrome reports</Alert.Title>
              <Alert.Description>Free up what is missing, then check again.</Alert.Description>
              <ul className="mt-2 list-disc pl-5">
                {status.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </Alert.Content>
          </Alert>
        ) : (
          <p className="text-small text-muted">
            <Link
              href="https://developer.chrome.com/docs/ai/prompt-api"
              rel="noreferrer"
              target="_blank"
            >
              Google&apos;s guide to the Prompt API
            </Link>{" "}
            explains how to turn it on.
          </p>
        )}

        <div className="app-actions">
          <Button onPress={onRetry} variant="primary">
            Check again
          </Button>
        </div>
      </section>
    </OnboardingFrame>
  );
}
