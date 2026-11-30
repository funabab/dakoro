import type { CloudAi } from "./types";

export {
  type CloudAi,
  CloudAiError,
  type CloudSchemaName,
  type CloudTextRequest,
  isQuotaError,
} from "./types";

/**
 * The app's cloud model provider (TECH-STACK 7.5). Every cloud call (a frame
 * reading and the key names on a device without Gemini Nano, and the end
 * judge on every device) asks this, so there is one place that decides where
 * such a call goes and one place that proves no image can be in it.
 *
 * Every build that ships uses Firebase AI Logic in `ONLY_IN_CLOUD`. A dev
 * server can be pointed at a local stand-in instead; that code sits behind
 * `import.meta.env.DEV`, which a build replaces with `false`, so the bundler
 * drops the branch and the module with it.
 */
let provider: Promise<CloudAi> | null = null;

async function createProvider(): Promise<CloudAi> {
  if (import.meta.env.DEV) {
    const { devCloudAi } = await import("./opencode.dev");
    const dev = devCloudAi(import.meta.env as Record<string, string | undefined>);
    if (dev) return dev;
  }
  const { createFirebaseCloudAi } = await import("./firebase-provider");
  return createFirebaseCloudAi();
}

export function cloudAi(): Promise<CloudAi> {
  provider ??= createProvider().catch((error: unknown) => {
    provider = null;
    throw error;
  });
  return provider;
}
