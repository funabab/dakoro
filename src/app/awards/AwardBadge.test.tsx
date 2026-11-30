import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { badgeArt } from "../badge-art";
import { AwardBadge } from "./AwardBadge";

afterEach(cleanup);

describe("the award badge", () => {
  it("draws the approved art for the award and tier", () => {
    const { container } = render(
      <AwardBadge award={{ id: "anchored", title: "Anchored", tier: "silver" }} size={64} />,
    );
    expect(container.querySelector(".award-badge .award-art")).toBeTruthy();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      badgeArt("anchored", "silver").src,
    );
  });

  it("keeps a one-off award on its one-off art", () => {
    const { container } = render(
      <AwardBadge
        award={{ id: "first-anchor", title: "First Anchor", tier: "bronze" }}
        size={64}
      />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      badgeArt("first-anchor", "one-off").src,
    );
  });

  it("leaves an unknown id empty rather than throwing", () => {
    const { container } = render(
      <AwardBadge
        award={{ id: "not-a-real-award", title: "Mystery", tier: "one-off" }}
        size={64}
      />,
    );
    expect(container.querySelector(".award-badge")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
  });
});
