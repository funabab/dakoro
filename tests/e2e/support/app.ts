import { test as base, expect, type Locator, type Page } from "@playwright/test";
import {
  type BrowserStubOptions,
  DEFAULT_BROWSER,
  type FrameVerdict,
  installBrowserStubs,
} from "./browser-stubs";

/**
 * The fixtures every app spec uses. They give the test browser the
 * capabilities it lacks (see `browser-stubs.ts`) and answer the few requests
 * that leave the machine, so a spec drives the real app from the first click
 * to the Firestore emulator and back.
 *
 * What is answered at the network edge:
 * - the cloud judge (Firebase AI Logic, PREFER_IN_CLOUD): a spec sets the
 *   verdict it wants, and the request is kept so the spec can prove what the
 *   app sent;
 * - on a device without Gemini Nano, the two other cloud calls (a frame
 *   reading and the key names), the same way, through `cloud`;
 * - the on-device text reader's worker: the real one needs a model run the
 *   test machine can't be relied on for, so a worker that speaks the same
 *   small protocol answers with the words a spec puts "on the screen", and
 *   the reader's model and wasm files are answered with small bodies;
 * - App Check's token exchange and reCAPTCHA's script;
 * - Hugging Face, which is refused: the voice model's files are seeded in the
 *   cache the way a finished download leaves them.
 * Google's loader script for Firebase Auth's popup sign-in is let through.
 * Anything else that tries to leave the machine is refused and recorded.
 */

export type JudgeVerdict = "done" | "unclear" | "not-done";

export interface Judge {
  /** What the next judge call answers. */
  verdict: JudgeVerdict;
  summary: string;
  /** The call fails, as with no network. */
  fails: boolean;
  /** The call is refused with this HTTP status (429 is the rate limit or quota). */
  failsWith: number | null;
  /** The JSON body of every judge request, oldest first. */
  readonly requests: string[];
}

/** The cloud reader's calls on a device without Gemini Nano. */
export interface CloudReader {
  /** What the cloud answers for each frame from now on. */
  reading: FrameVerdict;
  /** The key names the cloud prepares from a goal. */
  keyNames: string[];
  /** Every frame call fails with this HTTP status (429 is the quota). */
  failsWith: number | null;
  /** Every key-names call fails with this HTTP status. */
  keyNamesFailWith: number | null;
  /** The words the on-device text reader finds on the screen. */
  screen: string[];
  /** The JSON body of every frame-reading request, oldest first. */
  readonly frames: string[];
  /** The JSON body of every key-names request, oldest first. */
  readonly keyNameRequests: string[];
  /** The body of every cloud model request of any kind, oldest first. */
  readonly all: string[];
}

/** A stand-in for PaddleOCR.js's worker: the same messages, no model. */
const TEXT_READER_WORKER = `
self.onmessage = async (event) => {
  const { kind, type, requestId, payload } = event.data || {};
  if (kind !== "worker-transport-request") return;
  let result = {};
  if (type === "predict") {
    const source = payload.sources[0].imageBitmap;
    const width = source.width, height = source.height;
    source.close();
    const lines = await (await fetch("/__test/screen-text")).json();
    result = [{
      image: { width, height },
      items: lines.map((text, index) => ({
        text, score: 0.97,
        poly: [[40, 40 + index * 32], [40 + text.length * 9, 40 + index * 32],
               [40 + text.length * 9, 62 + index * 32], [40, 62 + index * 32]],
      })),
      runtime: { detProvider: "wasm" },
    }];
  }
  self.postMessage({ kind: "worker-transport-response", status: "success", requestId, payload: result });
};
`;

export interface AppFixtures {
  /** Browser capabilities for this test; `test.use({ browser: … })`. */
  device: Partial<BrowserStubOptions>;
  /** Whether Buddy's voice model is already in this browser's cache. */
  voiceModel: boolean;
  judge: Judge;
  cloud: CloudReader;
  /** Requests to anywhere but this machine that nothing answered. */
  outside: string[];
  /** Installed before the page loads; nothing to call. */
  stubs: undefined;
}

/** The pinned Phonon checkpoint the app's readiness check looks for. */
const VOICE_FILES_BASE =
  "https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f/";
const VOICE_FILES = [
  "config.json",
  "tokenizer.json",
  "model.q8.gguf",
  "default-voice.safetensors",
] as const;

function isLocal(url: string): boolean {
  try {
    const { hostname, protocol } = new URL(url);
    if (protocol === "data:" || protocol === "blob:" || protocol === "about:") return true;
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
  } catch {
    return true;
  }
}

function base64Url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

/** A token shaped like App Check's, so the SDK can read its issue time. */
function appCheckToken(): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    base64Url(JSON.stringify({ alg: "none", typ: "JWT" })),
    base64Url(JSON.stringify({ iat: now, exp: now + 3600 })),
    "test",
  ].join(".");
}

export const test = base.extend<AppFixtures>({
  device: [{}, { option: true }],
  voiceModel: [true, { option: true }],

  judge: async ({ page: _page }, use) => {
    await use({
      verdict: "done",
      summary: "Worked on the goal the whole time.",
      fails: false,
      failsWith: null,
      requests: [],
    });
  },

  cloud: async ({ page: _page }, use) => {
    await use({
      reading: "on-task",
      keyNames: ["electricity bill", "billing page"],
      failsWith: null,
      keyNamesFailWith: null,
      screen: [
        "Northfield Bank - Pay a bill",
        "Payee: City Power & Light - Electricity",
        "Amount due: $84.20",
        "Receipt to jordan.morales@example.com",
        "Card 4242 4242 4242 4242",
      ],
      frames: [],
      keyNameRequests: [],
      all: [],
    });
  },

  outside: async ({ page: _page }, use) => {
    await use([]);
  },

  stubs: [
    async ({ context, page, device, voiceModel, judge, cloud, outside }, use) => {
      await context.addInitScript(installBrowserStubs, { ...DEFAULT_BROWSER, ...device });

      // The on-device text reader (a device without Gemini Nano): its worker
      // is answered here, and it asks this route what is "on the screen".
      await context.route(/\/ocr\/runtime-[^/]+\/paddleocr-worker\.js$/, (route) =>
        route.fulfill({ contentType: "text/javascript", body: TEXT_READER_WORKER }),
      );
      // Its models and wasm are 31 MB that the stand-in worker never opens.
      // Fetching them in every spec starves the run, so the download step is
      // given small bodies; `cloud-reader.spec.ts` checks the real files are
      // served, and the real download was run by hand (TECH-STACK 7.4).
      await context.route(/\/ocr\/(models\/.+\.tar|runtime-[^/]+\/ort-wasm[^/]+)$/, (route) =>
        route.fulfill({ contentType: "application/octet-stream", body: "stand-in" }),
      );
      await context.route("**/__test/screen-text", (route) =>
        route.fulfill({ contentType: "application/json", body: JSON.stringify(cloud.screen) }),
      );

      await context.route(
        (url) => !isLocal(url.href),
        async (route) => {
          const url = route.request().url();
          if (/:(stream)?[gG]enerateContent/.test(url)) {
            const body = route.request().postData() ?? "";
            cloud.all.push(body);
            const text = (reply: unknown) =>
              route.fulfill({
                contentType: "application/json",
                body: JSON.stringify({
                  candidates: [
                    {
                      index: 0,
                      finishReason: "STOP",
                      content: { role: "model", parts: [{ text: JSON.stringify(reply) }] },
                    },
                  ],
                }),
              });
            // What Firebase AI Logic answers when the free limit is reached.
            const refuse = (status: number) =>
              route.fulfill({
                status,
                contentType: "application/json",
                body: JSON.stringify({
                  error: {
                    code: status,
                    status: status === 429 ? "RESOURCE_EXHAUSTED" : "UNAVAILABLE",
                    message:
                      status === 429
                        ? "Quota exceeded for metric: generate_content_free_tier_requests, limit: 20. Please retry in 40s."
                        : "The service is currently unavailable.",
                  },
                }),
              });
            // The three cloud prompts each open with their own first line.
            if (body.includes("You check whether a person is working")) {
              cloud.frames.push(body);
              if (cloud.failsWith !== null) {
                await refuse(cloud.failsWith);
                return;
              }
              await text({ verdict: cloud.reading, note: "What the screen showed." });
              return;
            }
            if (body.includes("You prepare the short labels")) {
              cloud.keyNameRequests.push(body);
              if (cloud.keyNamesFailWith !== null) {
                await refuse(cloud.keyNamesFailWith);
                return;
              }
              await text({ keyNames: cloud.keyNames });
              return;
            }
            judge.requests.push(body);
            if (judge.failsWith !== null) {
              await refuse(judge.failsWith);
              return;
            }
            if (judge.fails) {
              await route.abort("failed");
              return;
            }
            await route.fulfill({
              contentType: "application/json",
              body: JSON.stringify({
                candidates: [
                  {
                    index: 0,
                    finishReason: "STOP",
                    content: {
                      role: "model",
                      parts: [
                        {
                          text: JSON.stringify({ verdict: judge.verdict, summary: judge.summary }),
                        },
                      ],
                    },
                  },
                ],
              }),
            });
            return;
          }
          if (url.includes("firebaseappcheck.googleapis.com")) {
            await route.fulfill({
              contentType: "application/json",
              body: JSON.stringify({ token: appCheckToken(), ttl: "3600s" }),
            });
            return;
          }
          if (url.includes("/recaptcha/")) {
            // Enough of reCAPTCHA for App Check to initialise quietly; the
            // debug provider is what actually issues the token.
            await route.fulfill({
              contentType: "text/javascript",
              body: `(() => {
                const api = {
                  ready: (callback) => callback(),
                  render: () => "test-widget",
                  execute: async () => "test-recaptcha-token",
                };
                window.grecaptcha = { ...api, enterprise: api };
              })();`,
            });
            return;
          }
          // Firebase Auth's popup sign-in talks to its own window through
          // Google's loader script, emulator or not.
          if (url.startsWith("https://apis.google.com/")) {
            await route.continue();
            return;
          }
          // The Auth emulator's sign-in page asks a CDN for its styling.
          if (!url.includes("unpkg.com") && !url.includes("huggingface.co")) outside.push(url);
          await route.abort("blockedbyclient");
        },
      );

      if (voiceModel) {
        // The Cache API belongs to the origin, so seed it from a page of the
        // app's own before the app itself is opened.
        await page.goto("/robots.txt");
        await page.evaluate(
          async ({ base: prefix, files }) => {
            const cache = await caches.open("phonon-tts-v1");
            await Promise.all(
              files.map((file) => cache.put(prefix + file, new Response("seeded for tests"))),
            );
          },
          { base: VOICE_FILES_BASE, files: [...VOICE_FILES] },
        );
      }

      await use(undefined);
    },
    { auto: true },
  ],
});

export { expect };

// --------------------------------------------------------------------------
// The device, from a spec's side.
// --------------------------------------------------------------------------

export async function setReading(page: Page, verdict: FrameVerdict): Promise<void> {
  await page.evaluate((value) => window.__dakoroTest?.setReading(value), verdict);
}

export async function stopSharing(page: Page): Promise<void> {
  await page.evaluate(() => window.__dakoroTest?.stopSharing());
}

export async function shownNotifications(page: Page) {
  return page.evaluate(() => window.__dakoroTest?.notifications() ?? []);
}

/** Buddy's window, when the test lets it open. */
export function buddyWindow(page: Page) {
  return page.frameLocator('[data-testid="buddy-window"]');
}

// --------------------------------------------------------------------------
// Getting into the app.
// --------------------------------------------------------------------------

/**
 * The signed-in uid, read from this page's own Firebase Auth IndexedDB entry.
 * Diffing the Auth emulator's account list would break as soon as two specs
 * run at once: each would see the other's new account.
 */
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

    // Auth persists the user just after it reports the signed-in state, and a
    // loaded machine can take a moment; poll rather than race the write.
    for (let attempt = 0; attempt < 60; attempt++) {
      const uid = await readUid();
      if (uid) return uid;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("No signed-in user in Firebase Auth's IndexedDB.");
  });
}

/**
 * A new guest, through the real sign-in screen and Buddy setup, to the
 * dashboard. Returns the account's uid.
 */
export async function enterAsGuest(page: Page, options: { name?: string } = {}): Promise<string> {
  await page.goto("/app");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
  if (options.name) {
    await page.getByRole("textbox", { name: "Buddy calls you" }).fill(options.name);
  }
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
  return signedInUid(page);
}

/** The emulator's sign-in page is ready once its blocking scripts are done. */
export async function waitForGoogleWindow(popup: Page): Promise<void> {
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.waitForLoadState("load");
}

/** Clicks a trigger, then adds a new Google account in the emulator's window. */
export async function signInWithNewGoogleAccount(
  page: Page,
  trigger: Locator,
  email: string,
  name: string,
): Promise<void> {
  const popupPromise = page.waitForEvent("popup");
  await trigger.click();
  const popup = await popupPromise;
  await waitForGoogleWindow(popup);
  await popup.getByRole("button", { name: "Add new account" }).click();
  await popup.locator("#email-input").fill(email);
  await popup.locator("#display-name-input").fill(name);
  await popup.locator("#sign-in").click();
}

/** Clicks a trigger, then picks an account the emulator already has. */
export async function signInWithExistingGoogleAccount(
  page: Page,
  trigger: Locator,
  email: string,
): Promise<void> {
  const popupPromise = page.waitForEvent("popup");
  await trigger.click();
  const popup = await popupPromise;
  await waitForGoogleWindow(popup);
  await popup.locator(".js-reuse-account", { hasText: email }).click();
}

// --------------------------------------------------------------------------
// Sessions.
// --------------------------------------------------------------------------

export interface StartOptions {
  goal?: string;
  where?: "device" | "offline";
  mode?: "Relaxed" | "Focused" | "Locked in";
}

/** Sets a session up in the dashboard's composer and opens the session. */
export async function startSession(page: Page, options: StartOptions = {}): Promise<void> {
  const goal = options.goal ?? "Pay the electricity bill";
  await page.getByRole("textbox", { name: "What are you trying to get done?" }).fill(goal);
  if (options.where === "offline") {
    await page.getByRole("button", { name: "Where: This device" }).click();
    await page.getByRole("menuitemradio", { name: /Offline/ }).click();
  } else {
    // Gemini Nano prepares "Watching for" a moment after typing stops.
    await expect(page.locator(".watch__names").first()).not.toBeEmpty();
  }
  if (options.mode && options.mode !== "Relaxed") {
    await page.getByRole("button", { name: "Mode: Relaxed" }).click();
    await page.getByRole("menuitemradio", { name: new RegExp(options.mode) }).click();
  }
  await page.locator(".composer").getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/app\/session/);
  await expect(page.getByRole("heading", { name: "Session with Buddy" })).toBeVisible();
}

/** From Buddy's intro to watching: skip the plan and share the whole screen. */
export async function skipToWatching(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Skip" }).click();
  // With the plan skipped, Buddy asks for the screen, not for a plan.
  await expect(page.getByText("Share your whole screen when you're ready.")).toBeVisible();
  await expect(page.getByText(/What's your plan\?/)).toHaveCount(0);
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
}
