import { useRef, useState } from "react";
import { BUDDY_STYLES, seedAt } from "../buddy/avatar";
import { Dashboard } from "../dashboard/Dashboard";
import type { SessionSetup } from "../dashboard/types";
import { Eri } from "../Eri";
import { SetupModal } from "../session-setup/SetupModal";
import { GOAL_EXAMPLES, type SetupDraft } from "../session-setup/setup";
import { AppShell } from "../shell/AppShell";
import { APP_NAV, type AppPage, type ShellUser } from "../shell/nav";
import { AchievementsPreview, ActivityPreview, MomentPreview } from "./HistoryPreview";
import { RoutinesPreview } from "./RoutinesPreview";
import { SettingsPreview } from "./SettingsPreview";
import { EMPTY_DASHBOARD, FULL_DASHBOARD } from "./sample-dashboard";
import { recentActivity } from "./sample-history";

type Search = Record<string, string | undefined>;

const GOOGLE_USER: ShellUser = { kind: "google", name: "Tola Adeyemi", email: "tola@example.com" };

/**
 * The app shell with a static dashboard:
 * `?screen=shell&state=full|empty` plus `user=guest|google`,
 * `model=loading|ready`, `net=offline`, `collapsed=1|0`, `page=…`,
 * `notify=off`, `award=1`, `session=active`, `max=<minutes>`,
 * `buddy=<DiceBear style>` (Eri otherwise), `example=<0–7>` to fix the
 * placeholder, and `modal=open|typed|offline-task` for the setup modal.
 * Activity: `page=activity` plus `layout=split`, `filter=…`, `open=<id>`.
 * Achievements: `page=achievements` plus `layout=list`, `award_open=<id>`,
 * `fresh=<id,id>`; `moment=one|many` shows the award card on the dashboard and
 * `moment=one-open|many-open` the celebration dialog its See opens.
 * The first visit defaults to a guest whose models are still loading.
 */
const DEFAULTS: Omit<SetupDraft, "goal"> = { where: "device", minutes: 25, mode: "relaxed" };
const MODAL_GOAL = "Finish lesson 4 on the course page";

export function ShellPreview({ search }: { search: Search }) {
  const empty = search.state === "empty";
  const guest = search.user ? search.user === "guest" : empty;
  const loading = search.model ? search.model === "loading" : empty;
  const start = APP_NAV.find((item) => item.id === search.page)?.id ?? "dashboard";
  const [page, setPage] = useState<AppPage>(start);
  // The dashboard's recent activity is the top of the same sample log.
  const data = empty ? EMPTY_DASHBOARD : { ...FULL_DASHBOARD, activity: recentActivity(6) };
  const [fresh, setFresh] = useState<readonly string[]>(search.fresh?.split(",") ?? []);
  const [award, setAward] = useState(search.award_open);
  const [moment, setMoment] = useState(search.moment);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<SessionSetup | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [modal, setModal] = useState(Boolean(search.modal));
  const maxMinutes = Number(search.max) || 180;
  const running = search.session === "active" ? "Thesis chapter 3" : undefined;
  const example = search.example ? GOAL_EXAMPLES[Number(search.example)] : undefined;
  const style = BUDDY_STYLES.find((item) => item.id === search.buddy)?.id;
  function begin(setup: SessionSetup) {
    // Models still loading: a loading state, never an error (PRD 9.10).
    setBusy(loading);
    setTimeout(
      () => {
        setModal(false);
        setSession(setup);
      },
      loading ? 1400 : 0,
    );
  }
  const label = APP_NAV.find((item) => item.id === page)?.label;
  return (
    <AppShell
      initialCollapsed={
        search.collapsed === "1" ? true : search.collapsed === "0" ? false : undefined
      }
      model={loading ? "loading" : "ready"}
      offline={search.net === "offline"}
      onNavigate={setPage}
      onStart={() => setModal(true)}
      page={page}
      user={guest ? { kind: "guest" } : GOOGLE_USER}
    >
      {session ? (
        <section aria-labelledby="handoff-title" className="dash-later">
          <Eri pose="cheer" size={120} />
          <h1 id="handoff-title">The session view opens here</h1>
          <p>Setup hands it this. The view itself is designed on design/session-slice.</p>
          <pre className="dash-later__code">{JSON.stringify(session, null, 2)}</pre>
        </section>
      ) : page === "dashboard" ? (
        <Dashboard
          composerRef={composerRef}
          data={{
            ...data,
            name: guest ? "Friend" : data.name,
            buddyAvatar: style
              ? { kind: "dicebear", style, seed: seedAt(style, 3) }
              : data.buddyAvatar,
            notifications: search.notify === "off" ? "off" : data.notifications,
            award:
              search.award === "1"
                ? { title: "Anchored went up to silver", detail: "25 sessions completed" }
                : undefined,
          }}
          hour={19}
          busy={busy}
          example={example}
          maxMinutes={maxMinutes}
          offline={search.net === "offline"}
          onStart={begin}
          running={running}
          onSeeActivity={() => setPage("activity")}
        />
      ) : page === "activity" ? (
        <ActivityPreview
          data={data}
          empty={empty}
          onOpenAward={(id) => {
            setAward(id);
            setPage("achievements");
          }}
          onSeeCheckIns={() => setPage("dashboard")}
          onStart={() => setModal(true)}
          search={search}
        />
      ) : page === "achievements" ? (
        <AchievementsPreview empty={empty} fresh={fresh} initial={award} search={search} />
      ) : page === "routines" ? (
        <RoutinesPreview empty={empty} search={search} />
      ) : page === "settings" ? (
        <SettingsPreview guest={guest} search={search} />
      ) : (
        <section aria-labelledby="later-title" className="dash-later">
          <Eri pose="think" size={120} />
          <h1 id="later-title">{label}</h1>
          <p>This page isn't part of this design slice. The shell around it is.</p>
        </section>
      )}
      {moment && page === "dashboard" && !session ? (
        <MomentPreview
          onDismiss={() => {
            setMoment(undefined);
            composerRef.current?.focus();
          }}
          onDone={(ids) => {
            setMoment(undefined);
            setFresh(ids);
            setAward(undefined);
            setPage("achievements");
          }}
          state={moment}
        />
      ) : null}
      <SetupModal
        busy={busy}
        defaults={DEFAULTS}
        example={example}
        initial={
          search.modal === "typed" || search.modal === "offline-task"
            ? { goal: MODAL_GOAL, where: search.modal === "typed" ? "device" : "offline" }
            : undefined
        }
        isOpen={modal}
        maxMinutes={maxMinutes}
        onOpenChange={setModal}
        onStart={begin}
        running={running}
      />
    </AppShell>
  );
}
