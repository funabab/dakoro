import { Button, Card, Label, Separator, Slider } from "@heroui/react";
import { PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ComponentType } from "react";
import { BrushstrokeProgress } from "../onboarding/download-progress/BrushstrokeProgress";
import { JarProgress } from "../onboarding/download-progress/JarProgress";
import type { DownloadPhase, DownloadProgressProps } from "../onboarding/download-progress/shared";
import { TrailProgress } from "../onboarding/download-progress/TrailProgress";
import { OnboardingFrame } from "../onboarding/OnboardingFrame";
import { NANO_RUN, useDownloadSimulation, VOICE_RUN } from "./useDownloadSimulation";

const CONCEPTS: {
  key: string;
  name: string;
  idea: string;
  Component: ComponentType<DownloadProgressProps>;
}[] = [
  {
    key: "brush",
    name: "A · Brushstroke",
    idea: "A plum stroke paints itself across a paper strip, bristles and a dithered wet edge included.",
    Component: BrushstrokeProgress,
  },
  {
    key: "trail",
    name: "B · Eri's trail",
    idea: "Eri walks a dotted path and inks it in behind them, past three flags to the anchor.",
    Component: TrailProgress,
  },
  {
    key: "jar",
    name: "C · Paint jar",
    idea: "A hand-drawn jar fills with paint; the percentage is written on its label, the lid goes on at the end.",
    Component: JarProgress,
  },
];

export function initialSimState(state: string | undefined): {
  fraction: number;
  phase: DownloadPhase;
} {
  if (state === "starting" || state === "finishing" || state === "done") {
    return { fraction: state === "starting" ? 0 : 1, phase: state };
  }
  const percent = Number(state);
  if (Number.isFinite(percent) && percent > 0) {
    return { fraction: Math.min(100, percent) / 100, phase: "downloading" };
  }
  return { fraction: 0.42, phase: "downloading" };
}

/** `?screen=progress-concepts`: the three concepts side by side, on one shared simulated download. */
export function ProgressConcepts({ state }: { state?: string }) {
  const sim = useDownloadSimulation(initialSimState(state));
  const shared = { fraction: sim.fraction, phase: sim.phase };
  return (
    <OnboardingFrame>
      <section aria-labelledby="concepts-title" className="concepts">
        <header className="concepts__head">
          <p className="app-eyebrow">pick one</p>
          <h1 className="app-title" id="concepts-title">
            Download progress, three ways
          </h1>
          <p className="app-lead">
            All three use the same honest data Chrome gives us: a fraction that can sit at 0 for a
            while, then jump. No time estimates. Each row below is the same download.
          </p>
        </header>

        <Card className="concepts__controls" variant="secondary">
          <Card.Content className="concepts__controls-row">
            <div className="concepts__buttons">
              <Button onPress={() => sim.play(NANO_RUN)} size="md" variant="primary">
                <HugeiconsIcon icon={PlayIcon} size={18} strokeWidth={2} />
                Play a Gemini Nano run
              </Button>
              <Button onPress={() => sim.play(VOICE_RUN)} size="md" variant="secondary">
                Play a voice model run
              </Button>
            </div>
            <Slider
              aria-label="Scrub the download"
              className="concepts__slider"
              maxValue={100}
              onChange={(value) => {
                const percent = Array.isArray(value) ? (value[0] ?? 0) : value;
                sim.set(
                  percent === 0
                    ? { fraction: 0, phase: "starting" }
                    : { fraction: percent / 100, phase: "downloading" },
                );
              }}
              value={Math.round(sim.fraction * 100)}
            >
              <Label>Scrub</Label>
              <Slider.Output />
              <Slider.Track>
                <Slider.Fill />
                <Slider.Thumb />
              </Slider.Track>
            </Slider>
            <div className="concepts__buttons">
              {(["starting", "finishing", "done"] as const).map((phase) => (
                <Button
                  key={phase}
                  onPress={() => sim.set({ fraction: phase === "starting" ? 0 : 1, phase })}
                  size="sm"
                  variant="outline"
                >
                  {phase === "starting" ? "Starting" : phase === "finishing" ? "Unpacking" : "Done"}
                </Button>
              ))}
            </div>
          </Card.Content>
        </Card>

        <div className="concepts__grid">
          {CONCEPTS.map(({ key, name, idea, Component }) => (
            <Card className="concepts__card" key={key}>
              <Card.Header>
                <Card.Title>{name}</Card.Title>
                <Card.Description>{idea}</Card.Description>
              </Card.Header>
              <Card.Content className="concepts__rows" key={sim.runId}>
                <Row title="Gemini Nano · regular">
                  <Component {...shared} label="Gemini Nano" showNote />
                </Row>
                <Separator />
                <Row title="Voice model · compact">
                  <Component {...shared} label="Buddy's voice" size="compact" />
                </Row>
                <Separator />
                <Row title="Reduced motion">
                  <Component {...shared} label="Gemini Nano" motion="reduced" />
                </Row>
              </Card.Content>
            </Card>
          ))}
        </div>
      </section>
    </OnboardingFrame>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="concepts__row">
      <p className="concepts__row-title">{title}</p>
      {children}
    </div>
  );
}
