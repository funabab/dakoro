import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import "./public-page.css";

/**
 * A public page for the moments before the app has a screen: the root error
 * and the 404. The mark goes home; the state sits in the middle of the
 * viewport.
 */
export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div className="error-page error-page--public">
      <header className="error-page__bar">
        <Link aria-label="Dakoro home" className="error-page__mark" to="/">
          <img
            alt=""
            className="error-page__mark-light"
            height={36}
            src={lockupLight}
            width={141}
          />
          <img alt="" className="error-page__mark-dark" height={36} src={lockupDark} width={141} />
        </Link>
      </header>
      <main className="error-page__main" id="main">
        {children}
      </main>
    </div>
  );
}
