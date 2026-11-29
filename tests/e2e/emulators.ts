/**
 * REST helpers for the local Firebase emulators. They let a spec prove what
 * the app actually wrote without going through the app's own SDK.
 */
const project = process.env.GCLOUD_PROJECT ?? "demo-dakoro";

function emulatorHost(name: "FIREBASE_AUTH_EMULATOR_HOST" | "FIRESTORE_EMULATOR_HOST"): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run \`pnpm test:e2e\`.`);
  return value;
}

/** Every account in the Auth emulator, by uid. */
export async function listAuthUids(): Promise<string[]> {
  const response = await fetch(
    `http://${emulatorHost("FIREBASE_AUTH_EMULATOR_HOST")}/identitytoolkit.googleapis.com/v1/projects/${project}/accounts:query`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
      body: "{}",
    },
  );
  if (!response.ok) {
    throw new Error(`Auth emulator account query failed (HTTP ${response.status}).`);
  }

  const body = (await response.json()) as { userInfo?: Array<{ localId?: string }> };
  return (body.userInfo ?? []).flatMap((user) => (user.localId ? [user.localId] : []));
}

export interface EmulatorUserRecord {
  fields?: {
    timeZone?: { stringValue?: string };
    createdAt?: { timestampValue?: string };
    buddy?: { mapValue?: unknown };
  };
}

/** The `users/{uid}` document as the Firestore emulator stores it, or null. */
export async function readUserRecord(uid: string): Promise<EmulatorUserRecord | null> {
  const response = await fetch(
    `http://${emulatorHost("FIRESTORE_EMULATOR_HOST")}/v1/projects/${project}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
    { headers: { Authorization: "Bearer owner" } },
  );
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Firestore emulator read failed (HTTP ${response.status}).`);
  }
  return (await response.json()) as EmulatorUserRecord;
}

/**
 * Sets the Buddy profile on `users/{uid}` the way the approved setup screen
 * will, so a spec can act as a returning account. Uses the owner token: the
 * security rules are not part of this shortcut.
 */
export async function writeBuddyProfile(uid: string, userName = "Ada"): Promise<void> {
  const response = await fetch(
    `http://${emulatorHost("FIRESTORE_EMULATOR_HOST")}/v1/projects/${project}/databases/(default)/documents/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=buddy`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
      body: JSON.stringify({
        fields: {
          buddy: {
            mapValue: {
              fields: {
                userName: { stringValue: userName },
                avatar: {
                  mapValue: {
                    fields: {
                      style: { stringValue: "bottts" },
                      seed: { stringValue: "dot" },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Firestore emulator Buddy write failed (HTTP ${response.status}).`);
  }
}
