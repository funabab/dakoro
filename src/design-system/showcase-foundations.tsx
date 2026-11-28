import { useEffect, useState } from "react";
import { contrastRatio } from "./contrast";

const swatches = [
  { name: "Paper", token: "--background", against: "--foreground", sample: "--foreground" },
  { name: "Ink", token: "--foreground", against: "--background", sample: "--background" },
  { name: "Plum", token: "--accent", against: "--background", sample: "--accent-foreground" },
  { name: "Teal", token: "--secondary", against: "--background", sample: "--secondary-foreground" },
  { name: "Peel", token: "--peel", against: "--background", sample: "--background" },
  { name: "Success", token: "--success", against: "--background", sample: "--success-foreground" },
  { name: "Warning", token: "--warning", against: "--background", sample: "--warning-foreground" },
  { name: "Danger", token: "--danger", against: "--background", sample: "--danger-foreground" },
  { name: "Apricot fill", token: "--peel-fill", against: "--background" },
  { name: "Surface", token: "--surface", against: "--foreground", sample: "--surface-foreground" },
  { name: "Overlay", token: "--overlay", against: "--foreground", sample: "--overlay-foreground" },
  {
    name: "Field",
    token: "--field-background",
    against: "--foreground",
    sample: "--field-foreground",
  },
];

export function Palette() {
  const [colors, setColors] = useState<Record<string, string>>({});

  useEffect(() => {
    const root = document.documentElement;
    const read = () => {
      const styles = getComputedStyle(root);
      const tokens = new Set(swatches.flatMap(({ token, against }) => [token, against]));
      setColors(
        Object.fromEntries(
          [...tokens].map((token) => [token, styles.getPropertyValue(token).trim()]),
        ),
      );
    };
    const observer = new MutationObserver(read);
    observer.observe(root, { attributeFilter: ["data-theme"] });
    read();
    return () => observer.disconnect();
  }, []);

  return (
    <div>
      <h3 className="font-display text-h3 mb-4 font-bold">Plum &amp; Peel</h3>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 xl:grid-cols-6">
        {swatches.map(({ name, token, against, sample }) => {
          const hex = colors[token];
          const againstHex = colors[against];

          return (
            <li className="min-w-0" key={token}>
              <div
                aria-hidden="true"
                className="paper-shape font-display text-h2 flex min-h-20 items-center px-3 font-bold"
                style={{ backgroundColor: `var(${token})`, color: sample && `var(${sample})` }}
              >
                {sample ? "Aa" : null}
              </div>
              <p className="mt-2 font-bold">{name}</p>
              <p className="text-muted text-small">
                {hex?.toUpperCase()} ·{" "}
                {hex && againstHex && `${contrastRatio(hex, againstHex).toFixed(2)}:1`}
              </p>
              <p className="text-muted text-small">
                {sample
                  ? `with ${against === "--background" ? "paper" : "ink"}`
                  : "Illustration only"}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const specimens = [
  { name: "Display XL", className: "font-display font-extrabold text-display-xl", text: "Focus" },
  {
    name: "Display L",
    className: "font-display font-extrabold text-display-l",
    text: "Find your rhythm",
  },
  {
    name: "Heading 1",
    className: "font-display font-bold text-h1",
    text: "Make time for one thing",
  },
  {
    name: "Heading 2",
    className: "font-display font-bold text-h2",
    text: "Plan your next session",
  },
  {
    name: "Heading 3",
    className: "font-display font-semibold text-h3",
    text: "Pick up where you left off",
  },
  {
    name: "Body L",
    className: "text-body-l",
    text: "Set aside a little time for the work you want to do.",
  },
  { name: "Body", className: "text-body", text: "Buddy will keep you company while you work." },
  { name: "Small", className: "text-small", text: "Focus time can be changed before you start." },
  { name: "Caption", className: "font-bold text-caption", text: "Last session · 25 minutes" },
  {
    name: "Hand accent",
    className: "font-hand font-bold text-h2 text-peel-ink",
    text: "One thing",
  },
];

export function TypeScale() {
  return (
    <div>
      <p className="text-muted mb-5">Baloo 2 · Atkinson Hyperlegible Next · Caveat</p>
      <dl className="divide-border divide-y">
        {specimens.map(({ name, className, text }) => (
          <div
            className="grid min-w-0 items-baseline gap-2 py-3 sm:grid-cols-[8rem_minmax(0,1fr)]"
            key={name}
          >
            <dt className="text-muted text-small">{name}</dt>
            <dd className={className}>{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Treatments() {
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <div>
        <dt className="font-bold">Paper grain</dt>
        <dd className="paper-grain paper-shape bg-accent-soft mt-2 min-h-20" />
      </div>
      <div>
        <dt className="font-bold">Printed shadow</dt>
        <dd className="paper-shape printed-shadow bg-surface mt-2 min-h-20" />
      </div>
      <div>
        <dt className="font-bold">Dithered shadow</dt>
        <dd className="dither-shadow paper-shape bg-accent-soft mt-2 min-h-20" />
      </div>
      <div>
        <dt className="font-bold">Field radius</dt>
        <dd className="rounded-field border-border bg-field mt-2 min-h-20 border-2" />
      </div>
    </dl>
  );
}
