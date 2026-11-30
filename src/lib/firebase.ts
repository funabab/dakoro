import type { AI } from "firebase/ai";
import { type FirebaseApp, initializeApp } from "firebase/app";
import type { AppCheck } from "firebase/app-check";
import { type Auth, connectAuthEmulator, getAuth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { env } from "~/config/runtime";
import { JUDGE_GENERATION_CONFIG } from "./session/judge-config";

/**
 * The single Firebase app instance (TECH-STACK 6). Authentication lives on the
 * same app as AI Logic, so cloud judge calls carry the user's sign-in token.
 *
 * App Check is enforced for Cloud Firestore, so it starts with the app: a
 * Firestore request sent before App Check exists carries no token and is
 * refused. `getFirebase()` starts it in the background and `getFirestoreDb()`
 * waits for it. Against the emulators there is no App Check at all.
 *
 * Initialised lazily and only in the browser: the SPA shell is prerendered in
 * Node at build time, where none of this may run. The AI Logic SDK loads on
 * the first cloud call, not here, so signing in doesn't download it.
 */
export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
}

declare global {
  // Read by the App Check SDK when set before initialisation.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

/** Splits a validated `host:port` emulator address. */
function emulatorAddress(address: string): { host: string; port: number } {
  const separator = address.lastIndexOf(":");
  return {
    host: address.slice(0, separator),
    port: Number(address.slice(separator + 1)),
  };
}

let services: FirebaseServices | undefined;
let dbPromise: Promise<Firestore> | undefined;
/**
 * Set while a sign-out clears the previous account's cache. `getFirestoreDb()`
 * waits on it, so a sign-in that lands in the same tick never opens a second
 * client against the IndexedDB that is being cleared.
 */
let dbReset: Promise<void> | undefined;
let appCheckPromise: Promise<AppCheck> | undefined;
let aiPromise: Promise<AI> | undefined;

export function getFirebase(): FirebaseServices {
  if (typeof window === "undefined") {
    throw new Error("Firebase is browser-only; don't call getFirebase() during prerendering.");
  }
  if (services) return services;

  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });

  const auth = getAuth(app);
  if (env.VITE_USE_EMULATORS) {
    connectAuthEmulator(auth, `http://${env.VITE_AUTH_EMULATOR_HOST}`, {
      disableWarnings: true,
    });
  }

  services = { app, auth };
  // Start App Check now, so its first token is on its way before anything
  // asks Firestore. A failure here is not the end: `getFirestoreDb()` and
  // the AI path each try again.
  if (!env.VITE_USE_EMULATORS) void getAppCheck().catch(() => undefined);
  return services;
}

/** How long Firestore waits for App Check to start before going on without it. */
const APP_CHECK_WAIT_MS = 10_000;

/**
 * App Check, ready before Firestore is used (it is enforced for Firestore).
 * Never throws and never waits forever: when App Check can't start (its
 * chunk doesn't load, the configuration is refused), Firestore still starts,
 * so the cache still serves a returning account offline, and requests the
 * server then refuses reach the screens as their ordinary errors, with their
 * ordinary retries, instead of a splash that never ends.
 */
async function appCheckBeforeFirestore(): Promise<void> {
  if (env.VITE_USE_EMULATORS) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      getAppCheck(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("App Check took too long to start.")),
          APP_CHECK_WAIT_MS,
        );
      }),
    ]);
  } catch (error) {
    console.error("Dakoro couldn't start App Check; Firestore requests may be refused.", error);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The Firestore client, on the one app instance. Loaded on demand because the
 * first sign-in is what needs it (the user record); the sign-in screen itself
 * only needs Authentication.
 *
 * The cache is persistent and shared by every tab, so a returning account's
 * `users/{uid}` is still readable offline (PRD 9.18). `initializeFirestore`
 * must set the cache before the client is used, hence one call here. App
 * Check is started first (see `appCheckBeforeFirestore`).
 */
export function getFirestoreDb(): Promise<Firestore> {
  const { app } = getFirebase();
  dbPromise ??= (async () => {
    // A sign-out clears the previous account's cache; a sign-in that arrives
    // before the clear finishes must start its client after it.
    await dbReset;
    // Enforced for Firestore: no request may go out before App Check exists.
    await appCheckBeforeFirestore();
    const {
      connectFirestoreEmulator,
      initializeFirestore,
      persistentLocalCache,
      persistentMultipleTabManager,
    } = await import("firebase/firestore");
    const db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
    if (env.VITE_USE_EMULATORS) {
      const { host, port } = emulatorAddress(env.VITE_FIRESTORE_EMULATOR_HOST);
      connectFirestoreEmulator(db, host, port);
    }
    return db;
  })().catch((error: unknown) => {
    dbPromise = undefined;
    throw error;
  });
  return dbPromise;
}

/**
 * Removes the account's persisted Firestore cache on sign-out (TECH-STACK 6).
 * On a shared computer the next person must not find the previous account's
 * sessions, routines or verdicts in IndexedDB. `clearIndexedDbPersistence()`
 * only runs once the client is terminated, so both happen here; `terminate()`
 * also removes the instance from the app, and the next sign-in's
 * `getFirestoreDb()` therefore initialises a fresh client with the same
 * persistent cache. Best effort: the caller decides how to report a failure,
 * and sign-out itself has already happened.
 */
export function clearFirestoreAccountCache(): Promise<void> {
  const pending = dbPromise;
  dbPromise = undefined;
  if (!pending) return Promise.resolve();

  const clearing = (async () => {
    let db: Firestore;
    try {
      db = await pending;
    } catch {
      // Firestore never started, so it never cached anything.
      return;
    }
    const { clearIndexedDbPersistence, terminate } = await import("firebase/firestore");
    await terminate(db);
    await clearIndexedDbPersistence(db);
  })().finally(() => {
    dbReset = undefined;
  });

  dbReset = clearing;
  return clearing;
}

async function initAppCheck(app: FirebaseApp): Promise<AppCheck> {
  if (env.VITE_APPCHECK_DEBUG) globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  const { initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } = await import(
    "firebase/app-check"
  );
  const provider =
    env.VITE_APPCHECK_PROVIDER === "enterprise"
      ? new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY)
      : new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY);
  return initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
}

/**
 * App Check, initialised once for the app. Firestore (enforced) and cloud AI
 * Logic calls both need it. A failed initialisation is not cached, so a
 * later call can try again.
 */
export function getAppCheck(): Promise<AppCheck> {
  const { app } = getFirebase();
  appCheckPromise ??= initAppCheck(app).catch((error: unknown) => {
    appCheckPromise = undefined;
    throw error;
  });
  return appCheckPromise;
}

/**
 * The AI Logic client, on the one app instance. Loaded on demand so the auth
 * screens never download the AI SDK; App Check initialises first.
 */
export function getFirebaseAI(): Promise<AI> {
  const { app } = getFirebase();
  aiPromise ??= (async () => {
    await getAppCheck();
    const { getAI, GoogleAIBackend } = await import("firebase/ai");
    return getAI(app, { backend: new GoogleAIBackend() });
  })().catch((error: unknown) => {
    aiPromise = undefined;
    throw error;
  });
  return aiPromise;
}

/**
 * The end judge (PRD 9.7): PREFER_IN_CLOUD, text only (owner, 2026-11-30).
 * The SDK asks the cloud model and, when that call fails and Gemini Nano is
 * exactly "available", puts the same prompt to Nano on the device; it never
 * starts a download to do so. The mode says in the code what the judge does:
 * the cloud first, the device as the stand-in. The prompt is a text log, so
 * neither route can carry a screenshot. `onDeviceParams` are the session
 * options and the answer's shape that the app's own Nano client uses, so
 * Chrome answers for the same model. With a hybrid mode set,
 * the SDK ignores top-level model settings, so the model goes in inCloudParams.
 * It is asked through the cloud provider seam (`src/lib/cloud-ai`, TECH-STACK
 * 7.5), which is the only caller. The generation settings make the verdict the same for
 * the same log (`judge-config.ts`); like the model, they must be in
 * inCloudParams to be sent at all.
 */
export async function getJudgeModel() {
  const [{ getGenerativeModel, InferenceMode }, { JUDGE_CONSTRAINT, nanoSessionOptions }] =
    await Promise.all([import("firebase/ai"), import("./session/nano")]);
  return getGenerativeModel(await getFirebaseAI(), {
    mode: InferenceMode.PREFER_IN_CLOUD,
    inCloudParams: {
      model: env.VITE_JUDGE_MODEL,
      generationConfig: { ...JUDGE_GENERATION_CONFIG },
    },
    onDeviceParams: {
      createOptions: nanoSessionOptions(),
      promptOptions: { responseConstraint: JUDGE_CONSTRAINT },
    },
  });
}
