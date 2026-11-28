import { Button, Card } from "@heroui/react";
import { useState } from "react";
import { STICKER_ART } from "../landing/sticker-art";
import { useDesktopChrome } from "./use-desktop-chrome";

async function copyLandingLink(): Promise<boolean> {
  // Copy the site origin (the landing page), not the current section anchor.
  const url = `${window.location.origin}/`;
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    // Clipboard API unavailable (permissions, old browser): select-and-copy.
    try {
      const field = document.createElement("textarea");
      field.value = url;
      document.body.appendChild(field);
      field.select();
      const ok = document.execCommand("copy");
      field.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Small panel for phones and non-Chrome browsers: no sessions there. */
export function GetLinkPanel() {
  const [copied, setCopied] = useState(false);

  return (
    <Card className="max-w-sm p-5">
      <div className="flex items-start gap-3">
        <img
          alt=""
          className="h-12 w-12 shrink-0"
          height={STICKER_ART["eri-wave"].height}
          src={STICKER_ART["eri-wave"].src}
          width={STICKER_ART["eri-wave"].width}
        />
        <p className="text-body">
          Dakoro runs in Chrome on a computer. It uses the AI built into desktop Chrome, so your
          screen never leaves your machine. Open this page there to start.
        </p>
      </div>
      <Button
        className="mt-4"
        onPress={() => {
          void copyLandingLink().then((ok) => {
            setCopied(ok);
          });
        }}
        variant="secondary"
      >
        {copied ? "Link copied" : "Copy link"}
      </Button>
    </Card>
  );
}

/**
 * The landing page's single call to action.
 *
 * Desktop Chrome goes straight to the app; anything else gets the
 * Get-the-link panel. The first render always offers "Meet Buddy" so the
 * prerendered HTML matches hydration.
 */
export function LandingCta({ label = "Meet Buddy" }: { label?: string }) {
  const desktop = useDesktopChrome();
  const [panelOpen, setPanelOpen] = useState(false);

  if (desktop === false) {
    return (
      <span className="inline-flex flex-col items-start gap-3">
        <Button
          aria-expanded={panelOpen}
          onPress={() => {
            setPanelOpen((open) => !open);
          }}
        >
          Get the link
        </Button>
        {panelOpen ? <GetLinkPanel /> : null}
      </span>
    );
  }

  // A plain anchor with the design-system button classes: HeroUI's Button
  // is a <button> only, and this link must work with JS disabled.
  return (
    <a className="button button--md button--primary" href="/app">
      {label}
    </a>
  );
}
