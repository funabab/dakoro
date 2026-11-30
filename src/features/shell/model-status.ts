import { useEffect, useSyncExternalStore } from "react";
import { createModelLoader, type ModelLoader, type ModelStatus } from "~/lib/models/loader";
import { readerRoute } from "~/lib/models/route";
import { appNano, appOcr, appVoiceModel } from "~/lib/models/shared";
import type { Settings } from "../settings/settings";

export type { ModelStatus } from "~/lib/models/loader";

/**
 * The app's model loader (PRD 9.10): one for the page, over the shared Nano
 * client and voice model. The sidebar's indicator, session setup and the
 * session screen all read or drive it here.
 */
let loader: ModelLoader | null = null;

export function appModelLoader(): ModelLoader {
  loader ??= createModelLoader({
    // The reader this device uses (TECH-STACK 7.4): Gemini Nano, or the
    // on-device text reader when the browser has no Nano.
    loadNano: () => (readerRoute() === "cloud" ? appOcr().load() : appNano().ensureLoaded()),
    unloadReader: () => {
      // Chrome owns Nano's memory; the text reader's worker is ours to stop.
      if (readerRoute() === "cloud") appOcr().unload();
    },
    loadVoice: () => appVoiceModel().load(),
    unloadVoice: () => appVoiceModel().unload(),
  });
  return loader;
}

function subscribe(listener: () => void): () => void {
  return appModelLoader().subscribe(listener);
}

function snapshot(): ModelStatus {
  return appModelLoader().status();
}

/** Whether the on-device models are idle, loading or ready (PRD 9.10). */
export function useModelStatus(): ModelStatus {
  return useSyncExternalStore(subscribe, snapshot, () => "idle" as const);
}

/**
 * Runs the loader for the signed-in app. Nothing loads before the account is
 * known and onboarding is done, so the account's own loading setting applies
 * from the start (PRD 9.2); signing out unloads.
 */
export function useModelLoading(settings: Settings | null): void {
  const loading = settings?.modelLoading;
  const unloading = settings?.modelUnloading;
  const minutes = settings?.unloadAfterMinutes;
  const speaksAloud = settings?.speaksAloud;
  const active = settings !== null;

  useEffect(() => {
    if (!active || !loading || !unloading || minutes === undefined) return;
    const models = appModelLoader();
    models.configure({
      loading,
      unloading,
      unloadAfterMinutes: minutes,
      speaksAloud: speaksAloud ?? true,
    });
    models.start();
  }, [active, loading, unloading, minutes, speaksAloud]);

  useEffect(() => {
    if (active) return;
    loader?.stop();
  }, [active]);
}
