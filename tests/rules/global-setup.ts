import { readFileSync } from "node:fs";

/**
 * Wait until the Firestore emulator accepts rules.
 *
 * `firebase emulators:exec` starts the test command as soon as the emulator
 * process answers, but the emulator can keep answering `404 Not Found` on
 * `/emulator/v1/projects/<project>:securityRules` for a minute while it
 * finishes starting. The first test file's `initializeTestEnvironment` lands
 * in that window and the whole file fails with `Error: 404 Not Found`. This
 * runs once, before any test file, and retries until the endpoint accepts the
 * rules.
 */
export default async function waitForRulesEndpoint() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const project = process.env.GCLOUD_PROJECT;
  if (!host || !project) {
    throw new Error(
      "FIRESTORE_EMULATOR_HOST and GCLOUD_PROJECT must be set; run this through pnpm test:rules.",
    );
  }
  const url = `http://${host}/emulator/v1/projects/${project}:securityRules`;
  const body = JSON.stringify({
    rules: { files: [{ content: readFileSync("firestore.rules", "utf8") }] },
  });
  const budgetMs = 180_000;
  const startedAt = Date.now();
  let lastError = "no response";
  let nextNotice = 0;
  for (;;) {
    try {
      const response = await fetch(url, { method: "PUT", body });
      if (response.ok) {
        const waited = Math.round((Date.now() - startedAt) / 1000);
        if (waited >= 5) {
          console.log(`Firestore emulator accepted the rules after ${waited} s.`);
        }
        return;
      }
      lastError = `${response.status} ${await response.text()}`;
    } catch (error) {
      lastError = String(error);
    }
    const waited = Date.now() - startedAt;
    if (waited > budgetMs) {
      throw new Error(
        `The Firestore emulator did not accept the rules in ${budgetMs / 1000} s: ${lastError}`,
      );
    }
    if (waited >= nextNotice) {
      console.log(`Waiting for the Firestore emulator to accept the rules: ${lastError.trim()}`);
      nextNotice = waited + 10_000;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
