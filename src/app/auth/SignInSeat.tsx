import { Card } from "@heroui/react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { HERO_ART } from "../../landing/hero-art";
import { ThemeButton } from "../onboarding/OnboardingFrame";
import { EriGuide, useEriReaction } from "./EriGuide";
import { SignInForm, type SignInStatus } from "./SignInForm";

const TICKET = [
  ["Admits", "One"],
  ["Seat", "Next to Buddy"],
  ["Keeps", "Sessions, streaks, routines"],
] as const;

/**
 * Direction B, "Your seat": the landing hero's composition on plain paper
 * (giant Baloo with a painted window set in the line) and the sign-in as a
 * ticket with a tear-off stub, where Eri sits.
 */
export function SignInSeat({
  status,
  onGoogle,
  onGuest,
}: {
  status: SignInStatus;
  onGoogle?: () => void;
  onGuest?: () => void;
}) {
  const art = HERO_ART["hero-1-desk-night"];
  const eri = useEriReaction(status);
  return (
    <div className="sis">
      <header className="sis__bar">
        <span className="app-frame__mark">
          <img alt="Dakoro" className="app-mark-light" height={40} src={lockupLight} width={156} />
          <img alt="Dakoro" className="app-mark-dark" height={40} src={lockupDark} width={156} />
        </span>
        <ThemeButton />
      </header>

      <main className="sis__main" id="main">
        <div className="sis__hero" data-enter>
          <h1 aria-label="Your seat's ready." className="sis__title" id="sign-in-title">
            <span aria-hidden="true" className="sis__line">
              Your seat&rsquo;s
              <span className="sis__window">
                <picture>
                  <source sizes="50vw" srcSet={art.avifSrcset} type="image/avif" />
                  <img
                    alt=""
                    decoding="async"
                    height={art.height}
                    sizes="50vw"
                    src={art.src}
                    srcSet={art.webpSrcset}
                    width={art.width}
                  />
                </picture>
                <span className="sis__lamp" />
              </span>
            </span>
            <span aria-hidden="true" className="sis__line">
              ready.
            </span>
          </h1>
          <p className="sis__lead">
            Sign in to keep your sessions, streaks and routines, on any computer you use.
          </p>
        </div>

        <section aria-labelledby="sign-in-card-title" className="sis__ticket" data-enter>
          <Card className="sis__stub paper-grain">
            <EriGuide
              className="sis__eri"
              line={eri.line}
              pose={eri.pose}
              reactionKey={eri.key}
              size={124}
            />
          </Card>
          <Card className="sis__pass paper-grain">
            <div className="sis__pass-copy">
              <p className="app-eyebrow">admit one</p>
              <h2 className="sis__pass-title" id="sign-in-card-title">
                Sign in to Dakoro
              </h2>
              <p className="sis__pass-lead">New here? The same button sets up your account.</p>
              <dl className="sis__meta">
                {TICKET.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <SignInForm
              onAttention={eri.setAttention}
              onGoogle={onGoogle}
              onGuest={onGuest}
              status={status}
            />
          </Card>
        </section>
      </main>
    </div>
  );
}
