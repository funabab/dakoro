import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AWARDS } from "~/lib/progress/catalog";

// The award catalog lives in two places that must agree: the app's catalog
// (PRD Appendix B) and firestore.rules, which can't import it and so spells
// out every id and every tier's threshold. If they drift, the rules refuse
// an award the app has honestly earned, or accept a tier it hasn't.
const rules = readFileSync("firestore.rules", "utf8");

function body(name: string): string {
  const match = rules.match(
    new RegExp(`function ${name}\\(([^)]*)\\)\\s*\\{([\\s\\S]*?)\\n    \\}`),
  );
  expect(match, `${name}() not found in firestore.rules`).not.toBeNull();
  return match?.[2] ?? "";
}

const idsIn = (text: string) => [...text.matchAll(/awardId == '([a-z-]+)'/g)].map((m) => m[1]);

describe("the award catalog in firestore.rules", () => {
  const tiered = AWARDS.filter((award) => award.tiers);
  const oneOff = AWARDS.filter((award) => !award.tiers);

  it("names exactly the catalog's tiered awards as tiered", () => {
    expect(idsIn(body("isTieredAward")).sort()).toEqual(tiered.map((award) => award.id).sort());
  });

  it("knows exactly the catalog's ids", () => {
    const known = [...idsIn(body("isTieredAward")), ...idsIn(body("isKnownAwardId"))];
    expect(known.sort()).toEqual(AWARDS.map((award) => award.id).sort());
    expect(oneOff.length).toBeGreaterThan(0);
  });

  it("asks each tier for the catalog's threshold", () => {
    // The rules' expression is also valid JavaScript: run it as written.
    const expression = body("tierFloor")
      .replace(/^\s*return/, "")
      .replace(/;\s*$/, "");
    const tierFloor = new Function("awardId", "tier", `return (${expression});`) as (
      awardId: string,
      tier: string,
    ) => number;
    for (const award of tiered) {
      const floors = ["bronze", "silver", "gold", "diamond"].map((tier) =>
        tierFloor(award.id, tier),
      );
      expect(floors, award.id).toEqual([...(award.tiers ?? [])]);
    }
  });
});
