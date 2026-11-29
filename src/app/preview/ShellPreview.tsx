import { useRef, useState } from "react";
import { Dashboard } from "../dashboard/Dashboard";
import type { SessionSetup } from "../dashboard/types";
import { Eri } from "../Eri";
import { AppShell } from "../shell/AppShell";
import { APP_NAV, type AppPage, type ShellUser } from "../shell/nav";
import { EMPTY_DASHBOARD, FULL_DASHBOARD } from "./sample-dashboard";

type Search = Record<string, string | undefined>;

const GOOGLE_USER: ShellUser = { kind: "google", name: "Tola Adeyemi", email: "tola@example.com" };

/**
 * The app shell with a static dashboard:
 * `?screen=shell&state=full|empty` plus `user=guest|google`,
 * `model=loading|ready`, `net=offline`, `collapsed=1|0`, `page=…`,
 * `voice=0`, `notify=off`, `award=1`, `setup=a|b`, `session=active`,
 * `max=<minutes>`.
 * The first visit defaults to a guest whose models are still loading.
 */
export function ShellPreview({ search }: { search: Search }) {
  const empty = search.state === "empty";
  const guest = search.user ? search.user === "guest" : empty;
  const loading = search.model ? search.model === "loading" : empty;
  const start = APP_NAV.find((item) => item.id === search.page)?.id ?? "dashboard";
  const [page, setPage] = useState<AppPage>(start);
  const data = empty ? EMPTY_DASHBOARD : FULL_DASHBOARD;
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<SessionSetup | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const label = APP_NAV.find((item) => item.id === page)?.label;
  return (
    <AppShell
      initialCollapsed={
        search.collapsed === "1" ? true : search.collapsed === "0" ? false : undefined
      }
      model={loading ? "loading" : "ready"}
      offline={search.net === "offline"}
      onNavigate={setPage}
      onStart={() => {
        setPage("dashboard");
        requestAnimationFrame(() => composerRef.current?.focus());
      }}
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
            notifications: search.notify === "off" ? "off" : data.notifications,
            award:
              search.award === "1"
                ? { title: "Anchored went up to silver", detail: "25 sessions completed" }
                : undefined,
          }}
          hour={19}
          busy={busy}
          maxMinutes={Number(search.max) || 180}
          offline={search.net === "offline"}
          onStart={(setup) => {
            // Models still loading: a loading state, never an error (PRD 9.10).
            setBusy(loading);
            setTimeout(() => setSession(setup), loading ? 1400 : 0);
          }}
          running={search.session === "active" ? "Thesis chapter 3" : undefined}
          setup={search.setup === "b" ? "tray" : "chips"}
          voice={search.voice !== "0"}
          onSeeActivity={() => setPage("activity")}
        />
      ) : (
        <section aria-labelledby="later-title" className="dash-later">
          <Eri pose="think" size={120} />
          <h1 id="later-title">{label}</h1>
          <p>This page isn't part of this design slice. The shell around it is.</p>
        </section>
      )}
    </AppShell>
  );
}
