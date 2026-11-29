import { Card } from "@heroui/react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import type { PointerEvent } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import { SECTION_ART } from "../../landing/section-art";
import { ThemeButton } from "../onboarding/OnboardingFrame";
import { BuddyGlimpse } from "./BuddyGlimpse";
import { EriGuide, useEriReaction } from "./EriGuide";
import { SignInForm, type SignInStatus } from "./SignInForm";

/** Firefly positions over the grass: left %, bottom %, drift seconds, delay. */
const FLIES = [
  [6, 14, 9, 0],
  [14, 30, 11, 2.4],
  [24, 9, 8, 1.2],
  [33, 24, 13, 4],
  [44, 12, 10, 0.6],
  [52, 31, 12, 3.1],
  [61, 8, 9, 5.2],
  [47, 20, 7, 1.8],
] as const;

/**
 * Direction A, "In the world": the landing's dusk path fills the screen,
 * so pressing "Meet Buddy" on the landing's last band arrives in the same
 * painting. The sign-in is a printed card standing in the scene.
 */
export function SignInWorld({
  status,
  onGoogle,
  onGuest,
}: {
  status: SignInStatus;
  onGoogle?: () => void;
  onGuest?: () => void;
}) {
  const art = SECTION_ART["cta-dusk"];
  const eri = useEriReaction(status);
  const reduced = useReducedMotion();
  // Pointer parallax: -1…1 across the viewport, eased with a soft spring.
  const px = useSpring(useMotionValue(0), { stiffness: 60, damping: 18 });
  const py = useSpring(useMotionValue(0), { stiffness: 60, damping: 18 });
  const paintX = useTransform(px, (v) => v * -14);
  const paintY = useTransform(py, (v) => v * -8);
  const nearX = useTransform(px, (v) => v * 10);
  const nearY = useTransform(py, (v) => v * 6);
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (reduced || event.pointerType !== "mouse") return;
    px.set((event.clientX / window.innerWidth) * 2 - 1);
    py.set((event.clientY / window.innerHeight) * 2 - 1);
  };

  return (
    <div className="siw" data-status={status.kind} onPointerMove={onPointerMove}>
      <div aria-hidden="true" className="siw__scene">
        <motion.div className="siw__paint" style={{ x: paintX, y: paintY }}>
          <picture>
            <source sizes="130vw" srcSet={art.avifSrcset} type="image/avif" />
            <img
              alt=""
              decoding="async"
              height={art.height}
              sizes="130vw"
              src={art.src}
              srcSet={art.webpSrcset}
              width={art.width}
            />
          </picture>
        </motion.div>
        <div className="siw__light" />
        <div className="siw__stars" />
        <div className="siw__scrim" />
        <motion.div className="siw__flies" style={{ x: nearX, y: nearY }}>
          {FLIES.map(([left, bottom, seconds, delay]) => (
            <span
              key={`${left}-${bottom}`}
              style={{
                left: `${left}%`,
                bottom: `${bottom}%`,
                animationDuration: `${seconds}s, ${seconds / 2.5}s`,
                animationDelay: `-${delay}s`,
              }}
            />
          ))}
        </motion.div>
      </div>

      <header className="siw__bar">
        <img alt="Dakoro" className="siw__mark" height={40} src={lockupDark} width={156} />
        <ThemeButton />
      </header>

      <main className="siw__main" id="main">
        <div className="siw__copy" data-enter>
          <p className="siw__aside">welcome in</p>
          <h1 className="siw__title" id="sign-in-title">
            Pull up
            <br />a chair.
          </h1>
          <p className="siw__lead">
            Sign in to keep your sessions, streaks and routines, on any computer you use.
          </p>
        </div>

        <section aria-labelledby="sign-in-card-title" className="siw__seat" data-enter>
          <EriGuide
            className="siw__eri"
            line={eri.line}
            pose={eri.pose}
            reactionKey={eri.key}
            size={132}
            tail="right"
          />
          <Card className="siw__card paper-grain">
            <Card.Header>
              <Card.Title id="sign-in-card-title">Sign in to Dakoro</Card.Title>
              <Card.Description>New here? The same button sets up your account.</Card.Description>
            </Card.Header>
            <Card.Content>
              <SignInForm
                onAttention={eri.setAttention}
                onGoogle={onGoogle}
                onGuest={onGuest}
                status={status}
              />
            </Card.Content>
          </Card>
        </section>

        <motion.div className="siw__glimpse" data-enter style={{ x: nearX, y: nearY }}>
          <p className="siw__glimpse-note">Buddy keeps you company</p>
          <BuddyGlimpse />
        </motion.div>
      </main>
    </div>
  );
}
