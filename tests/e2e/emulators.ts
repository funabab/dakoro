/**
 * REST helpers for the local Firebase emulators. They let a spec prove what
 * the app actually wrote without going through the app's own SDK.
 *
 * The signed-in uid is read from the page's own Firebase Auth storage in
 * `auth.spec.ts`, not from the emulator's global account list: two specs can
 * run at once without stepping on each other's accounts.
 */
const project = process.env.GCLOUD_PROJECT ?? "demo-dakoro";

function firestoreHost(): string {
  const value = process.env.FIRESTORE_EMULATOR_HOST;
  if (!value) throw new Error("FIRESTORE_EMULATOR_HOST is missing. Run `pnpm test:e2e`.");
  return value;
}

/** A document path split into URL segments, so ids with spaces stay safe. */
function documentUrl(path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `http://${firestoreHost()}/v1/projects/${project}/databases/(default)/documents/${encoded}`;
}

const OWNER = { Authorization: "Bearer owner" };

export interface EmulatorBuddyProfile {
  userName?: { stringValue?: string };
  avatar?: {
    mapValue?: {
      fields?: {
        kind?: { stringValue?: string };
        style?: { stringValue?: string };
        seed?: { stringValue?: string };
      };
    };
  };
}

export interface EmulatorUserRecord {
  fields?: {
    timeZone?: { stringValue?: string };
    createdAt?: { timestampValue?: string };
    buddy?: { mapValue?: { fields?: EmulatorBuddyProfile } };
  };
}

/** The `users/{uid}` document as the Firestore emulator stores it, or null. */
export async function readUserRecord(uid: string): Promise<EmulatorUserRecord | null> {
  return (await readDocument(`users/${uid}`)) as EmulatorUserRecord | null;
}

/** Any document as the Firestore emulator stores it, or null when absent. */
export async function readDocument(
  path: string,
): Promise<{ fields?: Record<string, unknown> } | null> {
  const response = await fetch(documentUrl(path), { headers: OWNER });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Firestore emulator read failed (HTTP ${response.status}).`);
  }
  return (await response.json()) as { fields?: Record<string, unknown> };
}

/** Creates or replaces a document, bypassing the security rules. */
export async function writeDocument(path: string, fields: Record<string, unknown>): Promise<void> {
  const response = await fetch(documentUrl(path), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...OWNER },
    body: JSON.stringify({ fields }),
  });
  if (!response.ok) {
    throw new Error(`Firestore emulator write failed (HTTP ${response.status}).`);
  }
}

/** The document names in a collection, or [] when it has none. */
export async function listDocuments(path: string): Promise<string[]> {
  const response = await fetch(documentUrl(path), { headers: OWNER });
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(`Firestore emulator list failed (HTTP ${response.status}).`);
  }
  const body = (await response.json()) as { documents?: Array<{ name?: string }> };
  return (body.documents ?? []).flatMap((document) =>
    document.name ? [document.name.split("/").at(-1) ?? ""] : [],
  );
}

/**
 * Sets the Buddy profile on `users/{uid}` the way the approved setup screen
 * will, so a spec can act as a returning account. Uses the owner token: the
 * security rules are not part of this shortcut.
 */
export async function writeBuddyProfile(uid: string, userName = "Ada"): Promise<void> {
  const response = await fetch(
    `http://${firestoreHost()}/v1/projects/${project}/databases/(default)/documents/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=buddy`,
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
                      kind: { stringValue: "dicebear" },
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
