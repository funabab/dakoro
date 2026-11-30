// Writes the CI job summary: which tests needed a retry (flaky, still green)
// and which failed. The blob/list reporters show the details in the log; this
// makes the flaky ones visible without hiding a real failure, which still
// fails the job after its one retry.
import { appendFileSync } from "node:fs";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

interface Recorded {
  test: TestCase;
  result: TestResult;
}

class FlakyReporter implements Reporter {
  private readonly tests = new Map<string, Recorded>();

  onTestEnd(test: TestCase, result: TestResult): void {
    // The last attempt replaces an earlier one, so a flaky test keeps its
    // passing retry and a failed test keeps its final error.
    this.tests.set(test.id, { test, result });
  }

  onEnd(): void {
    const all = [...this.tests.values()];
    // outcome() is the classification Playwright itself uses: a pass on a
    // retry is "flaky", a test whose expected failure happened is "expected"
    // (not a failure), and a test that still fails is "unexpected". Status
    // plus retry cannot tell these apart, especially with test.fail().
    const flaky = all.filter(({ test }) => test.outcome() === "flaky");
    const failed = all.filter(({ test }) => test.outcome() === "unexpected");
    if (flaky.length === 0 && failed.length === 0) return;

    const titleOf = (test: TestCase) =>
      test
        .titlePath()
        .filter((part) => part.length > 0)
        .join(" › ");

    const lines = ["## Playwright e2e"];
    if (flaky.length > 0) {
      lines.push("", `### Flaky (${flaky.length}, passed on retry)`, "");
      for (const { test, result } of flaky) {
        lines.push(`- \`${titleOf(test)}\` (${result.retry} retry/retries)`);
      }
    }
    if (failed.length > 0) {
      lines.push("", `### Failed (${failed.length})`, "");
      for (const { test, result } of failed) {
        const error = result.error?.message?.split("\n").find((line) => line.trim());
        lines.push(`- \`${titleOf(test)}\` — ${error ?? result.status}`);
      }
    }
    const summary = `${lines.join("\n")}\n`;

    console.log(`\n${summary}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    }
  }
}

export default FlakyReporter;
