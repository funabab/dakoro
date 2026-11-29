import "../awards/award-moment.css";
import { useState } from "react";
import { AchievementsPage } from "../achievements/AchievementsPage";
import { AwardCarousel, type NewAward } from "../achievements/AwardCarousel";
import { awardById } from "../achievements/catalog";
import { ActivityPage } from "../activity/ActivityPage";
import type { Filter } from "../activity/log";
import { AwardMoment, type EarnedAward } from "../awards/AwardMoment";
import type { DashboardData } from "../dashboard/types";
import { SAMPLE_AWARDS, SAMPLE_LOG, SAMPLE_SINCE } from "./sample-history";

type Search = Record<string, string | undefined>;

/**
 * The activity page in the preview: `page=activity` plus
 * `layout=split` (the alternative), `filter=sessions|routines|awards`,
 * `open=<entry id>` for a session's record (`h-cover`, `h-not`, `h-read`,
 * `h-int`, `h-tech`) and `size=<entries per page>`.
 */
export function ActivityPreview({
  search,
  empty,
  data,
  onStart,
  onSeeCheckIns,
  onOpenAward,
}: {
  search: Search;
  empty: boolean;
  data: DashboardData;
  onStart: () => void;
  onSeeCheckIns: () => void;
  onOpenAward: (award: string) => void;
}) {
  return (
    <ActivityPage
      buddyAvatar={data.buddyAvatar}
      checkIns={data.checkIns}
      doneToday={data.doneToday}
      entries={empty ? [] : SAMPLE_LOG}
      initialFilter={search.filter as Filter | undefined}
      initialOpen={search.open}
      layout={search.layout === "split" ? "split" : "log"}
      onOpenAward={onOpenAward}
      onSeeCheckIns={onSeeCheckIns}
      onStart={onStart}
      pageSize={Number(search.size) || 40}
      since={SAMPLE_SINCE}
      streak={data.streak}
      today={data.today}
    />
  );
}

/**
 * Achievements in the preview: `page=achievements` plus `layout=list`
 * (the alternative), `award_open=<award id>` for a detail and
 * `fresh=<id,id>` for awards that just arrived. `state=empty` is a new
 * guest with nothing earned.
 */
export function AchievementsPreview({
  search,
  empty,
  fresh,
  initial,
}: {
  search: Search;
  empty: boolean;
  fresh: readonly string[];
  initial?: string;
}) {
  return (
    <AchievementsPage
      fresh={fresh}
      initial={initial}
      key={`${initial}-${fresh.join()}`}
      layout={search.layout === "list" ? "list" : "shelf"}
      states={empty ? {} : SAMPLE_AWARDS}
    />
  );
}

const ONE: readonly NewAward[] = [{ id: "on-a-roll", tier: "silver", fact: "7 days in a row" }];
const MANY: readonly NewAward[] = [
  ...ONE,
  { id: "show-up", tier: "bronze", fact: "10 check-in days" },
  { id: "safe-harbour", tier: "one-off", fact: "Signed in with Google" },
];

function forCard(award: NewAward): EarnedAward {
  const def = awardById(award.id);
  return {
    title: def?.title ?? award.id,
    icon: def?.icon as EarnedAward["icon"],
    tier: award.tier,
    detail: award.fact,
  };
}

/**
 * The celebration over the dashboard: `moment=one|many` shows the
 * approved award card, and its "See" opens the one dialog that steps
 * through the awards. `moment=one-open|many-open` starts with the dialog
 * open. Done goes to Achievements with those awards marked New.
 */
export function MomentPreview({
  state,
  onDone,
  onDismiss,
}: {
  state: string;
  onDone: (ids: readonly string[]) => void;
  onDismiss: () => void;
}) {
  const awards = state.startsWith("many") ? MANY : ONE;
  const [open, setOpen] = useState(state.endsWith("-open"));
  const [card, setCard] = useState(!state.endsWith("-open"));
  return (
    <>
      {card ? (
        <AwardMoment
          awards={awards.map(forCard)}
          onDismiss={onDismiss}
          onSee={() => {
            setCard(false);
            setOpen(true);
          }}
        />
      ) : null}
      <AwardCarousel
        awards={awards}
        isOpen={open}
        onOpenChange={(isOpen) => {
          setOpen(isOpen);
          if (!isOpen) onDone(awards.map((award) => award.id));
        }}
      />
    </>
  );
}
