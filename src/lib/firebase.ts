import { type AI, GoogleAIBackend, getAI, getGenerativeModel, InferenceMode } from "firebase/ai";
import { type FirebaseApp, initializeApp } from "firebase/app";
import {
  type AppCheck,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
} from "firebase/app-check";
import { type Auth, connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, type Firestore, getFirestore } from "firebase/firestore";
import { env } from "~/config/runtime";

/**
 * The single Firebase app instance (TECH-STACK 6). Authentication lives on the
 * same app as AI Logic, so cloud judge calls carry the user's sign-in token.
 * App Check tokens are only ever attached to cloud calls by the SDK.
 *
 * Initialised lazily and only in the browser: the SPA shell is prerendered in
 * Node at build time, where none of this may run.
 */
export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  appCheck: AppCheck;
  ai: AI;
}

declare global {
  // Read by the App Check SDK when set before initialisation.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

let services: FirebaseServices | undefined;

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

  if (env.VITE_APPCHECK_DEBUG) globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  const provider =
    env.VITE_APPCHECK_PROVIDER === "enterprise"
      ? new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY)
      : new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY);
  const appCheck = initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });

  const auth = getAuth(app);
  const db = getFirestore(app);
  if (env.VITE_USE_EMULATORS) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }

  const ai = getAI(app, { backend: new GoogleAIBackend() });

  services = { app, auth, db, appCheck, ai };
  return services;
}

/**
 * The cloud judge (PRD 9.7): ONLY_IN_CLOUD, text only. With a hybrid mode set,
 * the SDK ignores top-level model settings, so the model goes in inCloudParams.
 * On-device (Gemini Nano) models follow TECH-STACK 7.1 and are added with the
 * screen-reading work.
 */
export function getJudgeModel() {
  return getGenerativeModel(getFirebase().ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: env.VITE_JUDGE_MODEL },
  });
}
