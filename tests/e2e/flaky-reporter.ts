// Writes the CI job summary: which tests needed a retry (flaky, still green)
// and which failed. The blob/list reporters show the details in the log; this
// makes the flaky ones visible without hiding a real failure, which still
// fails the job after its one retry.
import { appendFileSync } from "node:fs";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

interface Recorded {
  title: string;
  status: TestResult["status"];
  retries: number;
  error?: string;
}

class FlakyReporter implements Reporter {
  private readonly tests = new Map<string, Recorded>();

  onTestEnd(test: TestCase, result: TestResult): void {
    this.tests.set(test.id, {
      title: test
        .titlePath()
        .filter((part) => part.length > 0)
        .join(" › "),
      status: result.status,
      retries: result.retry,
      ...(result.error?.message
        ? { error: result.error.message.split("\n").find((line) => line.trim()) }
        : {}),
    });
  }

  onEnd(): void {
    const all = [...this.tests.values()];
    const flaky = all.filter((test) => test.status === "passed" && test.retries > 0);
    const failed = all.filter((test) => test.status !== "passed" && test.status !== "skipped");
    if (flaky.length === 0 && failed.length === 0) return;

    const lines = ["## Playwright e2e"];
    if (flaky.length > 0) {
      lines.push("", `### Flaky (${flaky.length}, passed on retry)`, "");
      for (const test of flaky) {
        lines.push(`- \`${test.title}\` (${test.retries} retry/retries)`);
      }
    }
    if (failed.length > 0) {
      lines.push("", `### Failed (${failed.length})`, "");
      for (const test of failed) {
        lines.push(`- \`${test.title}\` — ${test.error ?? test.status}`);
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
