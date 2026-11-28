import { Button, Modal } from "@heroui/react";
import { useEffect, useState } from "react";
import {
  FILM_CREDIT_LICENCE,
  FILM_CREDIT_LICENCE_URL,
  FILM_CREDIT_NAME,
  FILM_CREDIT_STUDIO,
  FILM_TITLE,
  FILM_WATCH_URL,
  filmEmbedUrl,
} from "./film";
import { FILM_OPEN_EVENT } from "./SiteCursor";

/**
 * Open/close state for the film overlay. Closing returns focus to the
 * trigger (deferred past the overlay unmount, which otherwise leaves focus
 * on <body>).
 */
export function useFilmDialog(triggerRef: React.RefObject<HTMLElement | null>) {
  const [isOpen, setOpen] = useState(false);
  return {
    isOpen,
    open: () => {
      setOpen(true);
    },
    setOpen: (open: boolean) => {
      setOpen(open);
      if (!open) {
        window.setTimeout(() => {
          triggerRef.current?.focus({ preventScroll: true });
        }, 0);
      }
    },
  };
}

export type FilmDialogState = ReturnType<typeof useFilmDialog>;

/**
 * Full-screen film overlay, controlled through `isOpen`/`onOpenChange` on
 * the backdrop (no hidden trigger). The YouTube iframe mounts only while
 * the dialog is open (unmounting stops the audio), so no YouTube request
 * happens before the visitor clicks play.
 */
export function FilmDialog({ dialog }: { dialog: FilmDialogState }) {
  // Let the site cursor stand down while the demo plays (the pointer is
  // often over the YouTube iframe, where it cannot follow).
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(FILM_OPEN_EVENT, { detail: dialog.isOpen }));
  }, [dialog.isOpen]);

  return (
    <Modal.Backdrop
      className="film-overlay film-backdrop"
      isDismissable
      isOpen={dialog.isOpen}
      onOpenChange={dialog.setOpen}
      variant="opaque"
    >
      <Modal.Container className="film-overlay" placement="center">
        <Modal.Dialog aria-label={FILM_TITLE} className="film-panel" data-placement="center">
          <div className="mb-3 flex items-center justify-between gap-4">
            <span className="font-display text-h3 font-extrabold text-[var(--l-on-art)]">
              {FILM_TITLE}
            </span>
            <Button
              autoFocus
              className="film-close"
              onPress={() => {
                dialog.setOpen(false);
              }}
              variant="secondary"
            >
              Close
            </Button>
          </div>
          <div className="rounded-control-lg aspect-video w-full overflow-hidden bg-black">
            {dialog.isOpen ? (
              <iframe
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
                className="h-full w-full"
                src={filmEmbedUrl()}
                title={FILM_TITLE}
              />
            ) : null}
          </div>
          <p className="text-small mt-3 text-white/80">
            Placeholder film: {FILM_CREDIT_NAME} by {FILM_CREDIT_STUDIO},{" "}
            <a
              className="underline underline-offset-2"
              href={FILM_CREDIT_LICENCE_URL}
              rel="license noopener"
              target="_blank"
            >
              {FILM_CREDIT_LICENCE}
            </a>{" "}
            ·{" "}
            <a
              className="underline underline-offset-2"
              href={FILM_WATCH_URL}
              rel="noopener"
              target="_blank"
            >
              Watch on YouTube
            </a>
          </p>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** Index of the montage frame to show; frozen at 0 under reduced motion or while paused. */
export function useHeroFrame(count: number, frameMs: number, paused: boolean): number {
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (reduced || paused) {
      return;
    }
    const id = window.setInterval(() => {
      if (!document.hidden) {
        setIndex((i) => (i + 1) % count);
      }
    }, frameMs);
    return () => {
      window.clearInterval(id);
    };
  }, [count, frameMs, paused, reduced]);
  return reduced ? 0 : index;
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const list = window.matchMedia(query);
    setMatches(list.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
    };
    list.addEventListener("change", onChange);
    return () => {
      list.removeEventListener("change", onChange);
    };
  }, [query]);
  return matches;
}
