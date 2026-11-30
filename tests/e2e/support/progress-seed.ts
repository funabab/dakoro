import type { Page } from "@playwright/test";

/**
 * Firestore emulator fixtures for the progress screens. The app signs in as a
 * guest first, so the uid exists; then these helpers write the sessions,
 * activity and awards that user has, using the emulator's owner token. The
 * rules are not exercised here (the rules tests own that): a spec is proving
 * what the screens show, not what the database accepts.
 */

const project = process.env.GCLOUD_PROJECT ?? "demo-dakoro";

function firestoreHost(): string {
  const value = process.env.FIRESTORE_EMULATOR_HOST;
  if (!value) throw new Error("FIRESTORE_EMULATOR_HOST is missing. Run `pnpm test:e2e`.");
  return value;
}

function documentPath(uid: string, collection: string, id: string) {
  return `projects/${project}/databases/(default)/documents/users/${uid}/${collection}/${id}`;
}

function value(input: unknown): Record<string, unknown> {
  if (input === null) return { nullValue: null };
  if (typeof input === "string") return { stringValue: input };
  if (typeof input === "boolean") return { booleanValue: input };
  if (typeof input === "number") return { integerValue: String(Math.trunc(input)) };
  if (input instanceof Date) return { timestampValue: input.toISOString() };
  if (Array.isArray(input)) return { arrayValue: { values: input.map(value) } };
  throw new Error(`Unsupported Firestore fixture value: ${String(input)}`);
}

function fields(input: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(input)
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => [key, value(entry)]),
  );
}

export type SeedDocument = { collection: string; id: string; data: Record<string, unknown> };

/** Writes documents with the owner token, in one commit per 200 documents. */
export async function seedDocuments(
  uid: string,
  documents: readonly SeedDocument[],
): Promise<void> {
  for (let index = 0; index < documents.length; index += 200) {
    const writes = documents.slice(index, index + 200).map((document) => ({
      update: {
        name: documentPath(uid, document.collection, document.id),
        fields: fields(document.data),
      },
    }));
    const response = await fetch(
      `http://${firestoreHost()}/v1/projects/${project}/databases/(default)/documents:commit`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
        body: JSON.stringify({ writes }),
      },
    );
    if (!response.ok) {
      throw new Error(`Firestore emulator seed failed (HTTP ${response.status}).`);
    }
  }
}

/** Sets the recorded zone so day labels and check-ins are predictable. */
export async function writeTimeZone(uid: string, timeZone = "UTC"): Promise<void> {
  const response = await fetch(
    `http://${firestoreHost()}/v1/projects/${project}/databases/(default)/documents/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=timeZone`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
      body: JSON.stringify({ fields: { timeZone: { stringValue: timeZone } } }),
    },
  );
  if (!response.ok) {
    throw new Error(`Firestore emulator time zone write failed (HTTP ${response.status}).`);
  }
}

/** The signed-in uid, read from this page's own Firebase Auth IndexedDB entry. */
export async function signedInUid(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const readUid = async (): Promise<string | null> => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("firebaseLocalStorageDb");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        if (!db.objectStoreNames.contains("firebaseLocalStorage")) return null;
        const store = db
          .transaction("firebaseLocalStorage", "readonly")
          .objectStore("firebaseLocalStorage");
        const entries = await new Promise<Array<{ fbase_key?: string; value?: unknown }>>(
          (resolve, reject) => {
            const request = store.getAll();
            request.onsuccess = () =>
              resolve(request.result as Array<{ fbase_key?: string; value?: unknown }>);
            request.onerror = () => reject(request.error);
          },
        );
        for (const entry of entries) {
          if (!entry.fbase_key?.includes(":authUser:")) continue;
          const user = typeof entry.value === "string" ? JSON.parse(entry.value) : entry.value;
          if (typeof (user as { uid?: unknown } | null)?.uid === "string") {
            return (user as { uid: string }).uid;
          }
        }
        return null;
      } finally {
        db.close();
      }
    };

    for (let attempt = 0; attempt < 40; attempt++) {
      const uid = await readUid();
      if (uid) return uid;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("No signed-in user in Firebase Auth's IndexedDB.");
  });
}
