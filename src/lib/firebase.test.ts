import { beforeEach, describe, expect, it, vi } from "vitest";

let dbCount = 0;

const mocks = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({ name: "app" })),
  getAuth: vi.fn(() => ({ name: "auth" })),
  connectAuthEmulator: vi.fn(),
  initializeFirestore: vi.fn(() => ({ name: `db-${++dbCount}` })),
  persistentLocalCache: vi.fn(() => ({ kind: "persistent" })),
  persistentMultipleTabManager: vi.fn(() => ({ kind: "multi-tab" })),
  terminate: vi.fn(async () => undefined),
  clearIndexedDbPersistence: vi.fn(async () => undefined),
  getGenerativeModel: vi.fn((_ai: unknown, _params: unknown) => ({ name: "judge" })),
  initializeAppCheck: vi.fn((): unknown => ({ name: "app-check" })),
}));
/** The one setting these tests flip. */
const settings = vi.hoisted(() => ({ emulators: false }));

vi.mock("firebase/app", () => ({ initializeApp: mocks.initializeApp }));
vi.mock("firebase/auth", () => ({
  connectAuthEmulator: mocks.connectAuthEmulator,
  getAuth: mocks.getAuth,
}));
vi.mock("firebase/firestore", () => ({
  clearIndexedDbPersistence: mocks.clearIndexedDbPersistence,
  connectFirestoreEmulator: vi.fn(),
  initializeFirestore: mocks.initializeFirestore,
  persistentLocalCache: mocks.persistentLocalCache,
  persistentMultipleTabManager: mocks.persistentMultipleTabManager,
  terminate: mocks.terminate,
}));
vi.mock("firebase/app-check", () => ({
  initializeAppCheck: mocks.initializeAppCheck,
  ReCaptchaEnterpriseProvider: class {},
  ReCaptchaV3Provider: class {},
}));
vi.mock("firebase/ai", () => ({
  getAI: vi.fn(() => ({ name: "ai" })),
  GoogleAIBackend: class {},
  getGenerativeModel: mocks.getGenerativeModel,
  InferenceMode: {
    ONLY_IN_CLOUD: "only_in_cloud",
    ONLY_ON_DEVICE: "only_on_device",
    PREFER_IN_CLOUD: "prefer_in_cloud",
  },
}));
vi.mock("~/config/runtime", () => ({
  env: {
    VITE_FIREBASE_API_KEY: "key",
    VITE_FIREBASE_AUTH_DOMAIN: "auth.example",
    VITE_FIREBASE_PROJECT_ID: "project",
    VITE_FIREBASE_STORAGE_BUCKET: "bucket",
    VITE_FIREBASE_MESSAGING_SENDER_ID: "sender",
    VITE_FIREBASE_APP_ID: "app-id",
    get VITE_USE_EMULATORS() {
      return settings.emulators;
    },
    VITE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    VITE_FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    VITE_APPCHECK_DEBUG: false,
    VITE_APPCHECK_PROVIDER: "v3",
    VITE_RECAPTCHA_SITE_KEY: "site-key",
    VITE_JUDGE_MODEL: "gemini-3.5-flash-lite",
  },
}));

beforeEach(() => {
  vi.resetModules();
  dbCount = 0;
  for (const mock of Object.values(mocks)) mock.mockClear();
  mocks.terminate.mockImplementation(async () => undefined);
  mocks.clearIndexedDbPersistence.mockImplementation(async () => undefined);
  mocks.initializeAppCheck.mockReset();
  mocks.initializeAppCheck.mockImplementation(() => ({ name: "app-check" }));
  settings.emulators = false;
});

describe("App Check before Firestore (enforced for Cloud Firestore)", () => {
  it("starts App Check with the app, before anything asks Firestore", async () => {
    const { getFirebase } = await import("./firebase");

    getFirebase();

    await vi.waitFor(() => expect(mocks.initializeAppCheck).toHaveBeenCalledTimes(1));
    expect(mocks.initializeFirestore).not.toHaveBeenCalled();
  });

  it("does not initialise Firestore until App Check is ready", async () => {
    let ready: (value: unknown) => void = () => undefined;
    mocks.initializeAppCheck.mockImplementation(
      () =>
        new Promise((resolve) => {
          ready = resolve;
        }),
    );
    const { getFirestoreDb } = await import("./firebase");

    const opening = getFirestoreDb();
    await vi.waitFor(() => expect(mocks.initializeAppCheck).toHaveBeenCalledTimes(1));
    // Held: a request sent now would carry no App Check token and be refused.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mocks.initializeFirestore).not.toHaveBeenCalled();

    ready({ name: "app-check" });
    await expect(opening).resolves.toBeTruthy();
    expect(mocks.initializeFirestore).toHaveBeenCalledTimes(1);
    expect(mocks.initializeAppCheck.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.initializeFirestore.mock.invocationCallOrder[0] ?? 0,
    );
    // One App Check for the app, however many callers wait on it.
    expect(mocks.initializeAppCheck).toHaveBeenCalledTimes(1);
  });

  it("uses no App Check against the emulators", async () => {
    settings.emulators = true;
    const { getFirebase, getFirestoreDb } = await import("./firebase");

    getFirebase();
    await expect(getFirestoreDb()).resolves.toBeTruthy();

    expect(mocks.initializeAppCheck).not.toHaveBeenCalled();
    expect(mocks.initializeFirestore).toHaveBeenCalledTimes(1);
  });

  it("still opens Firestore when App Check can't start, and tries App Check again later", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.initializeAppCheck.mockImplementation(() => {
      throw new Error("appCheck/recaptcha-error");
    });
    const { getAppCheck, getFirestoreDb } = await import("./firebase");

    // No hang and no rejection: the screens get Firestore, and its own
    // errors, instead of a splash that never ends.
    await expect(getFirestoreDb()).resolves.toBeTruthy();
    expect(mocks.initializeFirestore).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalled();

    // The failure was not kept: the next caller initialises it afresh.
    mocks.initializeAppCheck.mockImplementation(() => ({ name: "app-check" }));
    await expect(getAppCheck()).resolves.toEqual({ name: "app-check" });
    logged.mockRestore();
  });

  it("stops waiting for an App Check that never answers", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.initializeAppCheck.mockImplementation(() => new Promise(() => undefined));
    const { getFirestoreDb } = await import("./firebase");
    vi.useFakeTimers();
    try {
      const opening = getFirestoreDb();
      await vi.advanceTimersByTimeAsync(9_000);
      expect(mocks.initializeFirestore).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      await expect(opening).resolves.toBeTruthy();
      expect(mocks.initializeFirestore).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      logged.mockRestore();
    }
  });
});

describe("clearFirestoreAccountCache", () => {
  it("does nothing when Firestore was never loaded", async () => {
    const { clearFirestoreAccountCache } = await import("./firebase");

    await clearFirestoreAccountCache();

    expect(mocks.terminate).not.toHaveBeenCalled();
    expect(mocks.clearIndexedDbPersistence).not.toHaveBeenCalled();
  });

  it("terminates the client, clears its cache, and starts a new client next time", async () => {
    const { clearFirestoreAccountCache, getFirestoreDb } = await import("./firebase");

    const first = await getFirestoreDb();
    await clearFirestoreAccountCache();

    expect(mocks.terminate).toHaveBeenCalledWith(first);
    expect(mocks.clearIndexedDbPersistence).toHaveBeenCalledWith(first);

    // `terminate()` removes the instance from the app, so the next sign-in
    // initialises a fresh one against the now-empty cache.
    const second = await getFirestoreDb();
    expect(second).not.toBe(first);
    expect(mocks.initializeFirestore).toHaveBeenCalledTimes(2);
  });

  it("holds a sign-in's client until the previous cache is cleared", async () => {
    const { clearFirestoreAccountCache, getFirestoreDb } = await import("./firebase");

    let release: (() => void) | undefined;
    const cleared = new Promise<void>((resolve) => {
      release = resolve;
    });
    mocks.terminate.mockImplementationOnce(async () => {
      await cleared;
    });

    const first = await getFirestoreDb();
    const clearing = clearFirestoreAccountCache();
    const nextClient = getFirestoreDb();

    // The new client waits on the clear instead of opening IndexedDB alongside
    // it; only the first client has been initialised so far.
    await Promise.resolve();
    expect(mocks.initializeFirestore).toHaveBeenCalledTimes(1);

    release?.();
    await clearing;

    const second = await nextClient;
    expect(second).not.toBe(first);
    expect(mocks.initializeFirestore).toHaveBeenCalledTimes(2);
  });

  it("lets the next client start when the clear fails", async () => {
    const { clearFirestoreAccountCache, getFirestoreDb } = await import("./firebase");

    await getFirestoreDb();
    mocks.terminate.mockRejectedValueOnce(new Error("blocked"));

    await expect(clearFirestoreAccountCache()).rejects.toThrow("blocked");

    // The failure is the caller's to log; the reset must not wedge sign-in.
    await expect(getFirestoreDb()).resolves.toBeTruthy();
    expect(mocks.initializeFirestore).toHaveBeenCalledTimes(2);
  });
});

describe("the cloud judge's model (PRD 9.7)", () => {
  it("prefers the cloud, for the configured model, with Nano as the stand-in", async () => {
    const { getJudgeModel } = await import("./firebase");
    const { JUDGE_CONSTRAINT, nanoSessionOptions } = await import("./session/nano");

    await getJudgeModel();

    expect(mocks.getGenerativeModel).toHaveBeenCalledTimes(1);
    const params = mocks.getGenerativeModel.mock.calls[0]?.[1];
    expect(params).toEqual({
      mode: "prefer_in_cloud",
      // With a hybrid mode the SDK reads the model and the generation
      // settings from here only; at the top level they would be ignored.
      inCloudParams: {
        model: "gemini-3.5-flash-lite",
        generationConfig: { temperature: 0, topP: 0.1, topK: 1, candidateCount: 1 },
      },
      // The same session options and answer shape as the app's Nano client.
      onDeviceParams: {
        createOptions: nanoSessionOptions(),
        promptOptions: { responseConstraint: JUDGE_CONSTRAINT },
      },
    });
  });
});
