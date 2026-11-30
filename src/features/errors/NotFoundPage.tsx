import { buttonVariants } from "@heroui/styles";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "./ErrorState";
import { PublicPage } from "./PublicPage";

/**
 * The 404. A signed-in app keeps its sidebar and offers the dashboard; a
 * public visitor gets the landing page and a way into the app. The link may
 * be old or the page may have moved, so the copy says both without a joke.
 */
export function NotFoundPage({ inApp = false }: { inApp?: boolean }) {
  const actions = inApp ? (
    <>
      <Link className={buttonVariants({ size: "lg", variant: "primary" })} to="/app/dashboard">
        Back to dashboard
      </Link>
      <Link className={buttonVariants({ size: "lg", variant: "secondary" })} to="/">
        Go home
      </Link>
    </>
  ) : (
    <>
      <Link className={buttonVariants({ size: "lg", variant: "primary" })} to="/">
        Go home
      </Link>
      <Link className={buttonVariants({ size: "lg", variant: "secondary" })} to="/app">
        Open Dakoro
      </Link>
    </>
  );

  const state = (
    <ErrorState
      actions={actions}
      headingId="not-found-title"
      pose="lost"
      title="This page isn't here"
    >
      The link may be old, or the page may have moved.
    </ErrorState>
  );

  if (inApp) {
    return (
      <section aria-labelledby="not-found-title" className="error-page error-page--in-app">
        {state}
      </section>
    );
  }

  return <PublicPage>{state}</PublicPage>;
}
