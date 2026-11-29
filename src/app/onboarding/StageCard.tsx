import { Card } from "@heroui/react";
import type { ReactNode } from "react";
import { Eri, type EriPose } from "../Eri";

/**
 * The right-hand stage of a step: a printed Card, with Eri perched on its
 * top edge (outside the content, so Eri never covers text or controls).
 */
export function StageCard({
  title,
  titleId,
  eri,
  children,
  className,
  size = "regular",
}: {
  /** `hero`: a full-width stage with more room inside. */
  size?: "regular" | "hero";
  title?: ReactNode;
  titleId?: string;
  eri?: { pose: EriPose; flip?: boolean; bubble?: string };
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={["stage", className].filter(Boolean).join(" ")} data-size={size}>
      {eri ? (
        <div className="stage__eri" data-flip={eri.flip || undefined}>
          {eri.bubble ? (
            <p className="app-bubble deco-bubble deco-dither-shadow" data-enter>
              {eri.bubble}
            </p>
          ) : null}
          <Eri flip={eri.flip} pose={eri.pose} size={size === "hero" ? 136 : 112} />
        </div>
      ) : null}
      <Card className="stage__card">
        {title ? (
          <Card.Header>
            <Card.Title id={titleId}>{title}</Card.Title>
          </Card.Header>
        ) : null}
        <Card.Content>{children}</Card.Content>
      </Card>
    </div>
  );
}
