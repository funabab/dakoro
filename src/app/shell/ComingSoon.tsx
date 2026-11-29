import { Eri } from "../Eri";

/**
 * A destination the shell links to but that has no design yet. One heading,
 * one line, Eri: nothing else, so the empty page doesn't pretend to be more
 * than a placeholder.
 */
export function ComingSoon({ title }: { title: string }) {
  return (
    <section aria-labelledby="coming-soon-title" className="app-later">
      <Eri pose="think" size={120} />
      <h1 id="coming-soon-title" tabIndex={-1}>
        {title}
      </h1>
      <p>Coming soon</p>
    </section>
  );
}
