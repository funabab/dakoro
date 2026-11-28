import { Button, Card } from "@heroui/react";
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
                className="rounded-control-lg border-foreground font-display text-h2 flex min-h-20 items-center border-2 px-3 font-bold"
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

export function UsageRules() {
  return (
    <div className="grid gap-7 xl:grid-cols-2">
      <div>
        <h3 className="font-display text-h3 font-bold">Corners</h3>
        <p className="mt-2 mb-4">
          Keep control corners even and upright. Reserve uneven corners and tilt for decoration.
        </p>
        <dl className="rounded-control-lg bg-surface grid grid-cols-2 gap-4 p-4">
          <div>
            <dt className="text-small mb-3 font-bold">Do · Even corners</dt>
            <dd>
              <Button variant="secondary">Start session</Button>
            </dd>
          </div>
          <div>
            <dt className="text-small mb-3 font-bold">Don’t · Tilt a control</dt>
            <dd>
              <span
                aria-hidden="true"
                className="deco-sticker bg-default text-small inline-block -rotate-2 px-3 py-1.5 font-bold"
              >
                Start session
              </span>
            </dd>
          </div>
        </dl>
      </div>
      <div>
        <h3 className="font-display text-h3 font-bold">Shadows</h3>
        <p className="mt-2 mb-4">
          Use solid print on primary buttons, cards, focused inputs and overlays. Save dither for
          Buddy’s voice and decorative pieces.
        </p>
        <dl className="rounded-control-lg bg-surface grid grid-cols-2 gap-4 p-4">
          <div>
            <dt className="text-small mb-3 font-bold">Do · Print the main action</dt>
            <dd>
              <Button>Start session</Button>
            </dd>
          </div>
          <div>
            <dt className="text-small mb-3 font-bold">Don’t · Dither a control</dt>
            <dd>
              <span
                aria-hidden="true"
                className="deco-sticker deco-dither-shadow bg-accent text-accent-foreground text-small inline-block px-3 py-1.5 font-bold"
              >
                Start session
              </span>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function Treatments() {
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
      <div>
        <dt className="font-bold">Paper grain</dt>
        <dd className="paper-grain deco-frame bg-accent-soft mt-2 min-h-20" />
        <dd className="text-muted text-small mt-2">Page backgrounds and decorative surfaces.</dd>
      </div>
      <div>
        <dt className="font-bold">Control radius</dt>
        <dd className="rounded-control-md border-border bg-field mt-2 min-h-20 border-2" />
        <dd className="text-muted text-small mt-2">Buttons, fields and other controls.</dd>
      </div>
      <div>
        <dt className="font-bold">Decorative radius</dt>
        <dd className="deco-sticker bg-accent-soft mt-2 min-h-20" />
        <dd className="text-muted text-small mt-2">
          Bubbles, stickers, frames and marketing panels.
        </dd>
      </div>
      <div>
        <dt className="font-bold">Printed shadow</dt>
        <dd>
          <Card aria-hidden="true" className="mt-2 min-h-20">
            <Card.Content>Session notes</Card.Content>
          </Card>
        </dd>
        <dd className="text-muted text-small mt-2">
          Primary buttons, cards, focused inputs and overlays.
        </dd>
      </div>
      <div>
        <dt className="font-bold">Dithered shadow</dt>
        <dd className="deco-bubble deco-dither-shadow bg-accent-soft mt-2 min-h-20" />
        <dd className="text-muted text-small mt-2">
          Bubbles, stickers, floating examples and marquee chips.
        </dd>
      </div>
    </dl>
  );
}
