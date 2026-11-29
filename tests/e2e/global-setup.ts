/**
 * Fails the whole run unless the Firebase emulators are answering. Playwright's
 * web server also refuses to start without them (scripts/e2e-server.mjs); this
 * check proves the processes behind the variables are actually up before any
 * spec can write a guest account.
 */
export default async function globalSetup() {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
  const project = process.env.GCLOUD_PROJECT ?? "demo-dakoro";

  if (!authHost || !firestoreHost) {
    throw new Error(
      "Missing FIREBASE_AUTH_EMULATOR_HOST or FIRESTORE_EMULATOR_HOST. " +
        "Run `pnpm test:e2e`, which starts both emulators around Playwright.",
    );
  }

  const auth = await fetch(`http://${authHost}/emulator/v1/projects/${project}/config`);
  if (!auth.ok) {
    throw new Error(
      `The Auth emulator at ${authHost} did not answer (HTTP ${auth.status}). ` +
        "Run `pnpm test:e2e`.",
    );
  }

  const firestore = await fetch(
    `http://${firestoreHost}/v1/projects/${project}/databases/(default)/documents/users`,
    { headers: { Authorization: "Bearer owner" } },
  );
  if (!firestore.ok) {
    throw new Error(
      `The Firestore emulator at ${firestoreHost} did not answer (HTTP ${firestore.status}). ` +
        "Run `pnpm test:e2e`.",
    );
  }
}
