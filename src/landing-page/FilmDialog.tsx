import { Button, Modal, useOverlayState } from "@heroui/react";
import { useEffect, useRef, useState } from "react";
import {
  FILM_CREDIT_LICENCE,
  FILM_CREDIT_LICENCE_URL,
  FILM_CREDIT_NAME,
  FILM_CREDIT_STUDIO,
  FILM_TITLE,
  FILM_WATCH_URL,
  filmEmbedUrl,
} from "./film";

export function useFilmDialog(triggerRef: React.RefObject<HTMLElement | null>) {
  const dialog = useOverlayState({
    onOpenChange: (open) => {
      // Return focus to the hero button when the dialog closes. Deferred
      // past the overlay unmount, which otherwise yanks focus to <body>.
      if (!open) {
        window.setTimeout(() => {
          triggerRef.current?.focus();
        }, 0);
      }
    },
  });
  return dialog;
}

/**
 * Full-screen film overlay. The YouTube iframe mounts only while the dialog
 * is open (unmounting stops the audio) — no YouTube request happens before
 * the visitor clicks play.
 */
export function FilmDialog({ dialog }: { dialog: ReturnType<typeof useFilmDialog> }) {
  return (
    <Modal state={dialog}>
      <Modal.Backdrop className="film-overlay" isDismissable variant="opaque">
        <Modal.Container className="film-overlay" size="full">
          <Modal.Dialog aria-label={FILM_TITLE} className="film-panel">
            <Button
              autoFocus
              className="film-close"
              onPress={() => {
                dialog.close();
              }}
              variant="secondary"
            >
              Close
            </Button>
            <div className="rounded-control-lg mx-auto aspect-video w-full max-w-6xl overflow-hidden border-2 border-white/20">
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
            <p className="text-small mx-auto mt-3 max-w-6xl text-white/80">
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
    </Modal>
  );
}

/** Pause-while-open helper: the montage interval skips ticks when set. */
export function usePausedWhileOpen(isOpen: boolean): React.MutableRefObject<boolean> {
  const pausedRef = useRef(false);
  useEffect(() => {
    pausedRef.current = isOpen;
  }, [isOpen]);
  return pausedRef;
}

export function useHeroFrame(
  count: number,
  frameMs: number,
  pausedRef: React.RefObject<boolean>,
): number {
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (reduced) {
      return;
    }
    const id = window.setInterval(() => {
      if (!pausedRef.current && !document.hidden) {
        setIndex((i) => (i + 1) % count);
      }
    }, frameMs);
    return () => {
      window.clearInterval(id);
    };
  }, [count, frameMs, pausedRef, reduced]);
  return reduced ? 0 : index;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setReduced(event.matches);
    };
    query.addEventListener("change", onChange);
    return () => {
      query.removeEventListener("change", onChange);
    };
  }, []);
  return reduced;
}
