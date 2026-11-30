import { Button, Popover } from "@heroui/react";
import { useState } from "react";
import { STICKER_ART } from "./art/sticker-art";
import { ArrowIcon } from "./icons";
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

/** Small panel for phones, Firefox and Safari: no sessions there. */
export function GetLinkPanel() {
  const [copied, setCopied] = useState(false);
  const eri = STICKER_ART["eri-wave"];

  return (
    <div className="grid gap-4">
      <div className="flex items-start gap-3">
        <img
          alt=""
          className="-mt-1 -ml-1 h-16 w-16 shrink-0 -rotate-6"
          height={eri.height}
          src={eri.src}
          width={eri.width}
        />
        <p className="text-body">
          <strong className="font-display text-h3 block leading-tight">
            Dakoro runs in Chrome on a computer.
          </strong>
          It reads your screen on your own machine, and no screenshot ever leaves it. Open this page
          there to start.
        </p>
      </div>
      <Button
        className="justify-self-start"
        onPress={() => {
          void copyLandingLink().then((ok) => {
            setCopied(ok);
          });
        }}
      >
        {copied ? "Link copied" : "Copy link"}
      </Button>
    </div>
  );
}

/**
 * The landing page's single call to action.
 *
 * A desktop Chromium browser (Chrome, Edge, Brave, Opera, Vivaldi) goes
 * straight to the app; anything else gets the Get-the-link panel. The first render always offers "Meet Buddy" so the
 * prerendered HTML matches hydration.
 */
export function LandingCta({ size = "md" }: { size?: "md" | "lg" }) {
  const desktop = useDesktopChrome();
  const sizeClass = size === "lg" ? "button--lg landing-cta-lg" : "button--md";

  if (desktop === false) {
    return (
      <Popover>
        <Button className={size === "lg" ? "landing-cta-lg" : undefined} size={size}>
          Get the link
          <ArrowIcon />
        </Button>
        <Popover.Content className="w-[min(24rem,calc(100vw-2rem))]" placement="bottom end">
          <Popover.Dialog aria-label="Get the link">
            <GetLinkPanel />
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    );
  }

  // A plain anchor with the design-system button classes: HeroUI's Button
  // is a <button> only, and this link must work with JS disabled.
  return (
    <a className={`button ${sizeClass} button--primary`} href="/app">
      Meet Buddy
      <ArrowIcon />
    </a>
  );
}
