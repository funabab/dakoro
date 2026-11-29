import type { AI } from "firebase/ai";
import { type FirebaseApp, initializeApp } from "firebase/app";
import type { AppCheck } from "firebase/app-check";
import { type Auth, connectAuthEmulator, getAuth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { env } from "~/config/runtime";

/**
 * The single Firebase app instance (TECH-STACK 6). Authentication lives on the
 * same app as AI Logic, so cloud judge calls carry the user's sign-in token.
 * App Check tokens are only ever attached to cloud calls by the SDK.
 *
 * Initialised lazily and only in the browser: the SPA shell is prerendered in
 * Node at build time, where none of this may run. The AI Logic and App Check
 * SDKs load on the first cloud call, not here, so signing in doesn't download
 * them (the AppGate chunk warning).
 */
export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
}

declare global {
  // Read by the App Check SDK when set before initialisation.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

let services: FirebaseServices | undefined;
let dbPromise: Promise<Firestore> | undefined;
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
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  }

  services = { app, auth };
  return services;
}

/**
 * The Firestore client, on the one app instance. Loaded on demand because the
 * first sign-in is what needs it (the user record); the sign-in screen itself
 * only needs Authentication.
 *
 * The cache is persistent and shared by every tab, so a returning account's
 * `users/{uid}` is still readable offline (PRD 9.18). `initializeFirestore`
 * must set the cache before the client is used, hence one call here.
 */
export function getFirestoreDb(): Promise<Firestore> {
  const { app } = getFirebase();
  dbPromise ??= (async () => {
    const {
      connectFirestoreEmulator,
      initializeFirestore,
      persistentLocalCache,
      persistentMultipleTabManager,
    } = await import("firebase/firestore");
    const db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
    if (env.VITE_USE_EMULATORS) connectFirestoreEmulator(db, "127.0.0.1", 8080);
    return db;
  })().catch((error: unknown) => {
    dbPromise = undefined;
    throw error;
  });
  return dbPromise;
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
 * App Check is only needed for cloud AI Logic calls, so it initialises on the
 * first of those instead of during sign-in. A failed initialisation is not
 * cached, so a later call can try again.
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
 * The cloud judge (PRD 9.7): ONLY_IN_CLOUD, text only. With a hybrid mode set,
 * the SDK ignores top-level model settings, so the model goes in inCloudParams.
 * On-device (Gemini Nano) models follow TECH-STACK 7.1 and are added with the
 * screen-reading work.
 */
export async function getJudgeModel() {
  const { getGenerativeModel, InferenceMode } = await import("firebase/ai");
  return getGenerativeModel(await getFirebaseAI(), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: env.VITE_JUDGE_MODEL },
  });
}
