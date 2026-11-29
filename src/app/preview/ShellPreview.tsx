import { useState } from "react";
import { Dashboard } from "../dashboard/Dashboard";
import { Eri } from "../Eri";
import { AppShell } from "../shell/AppShell";
import { APP_NAV, type AppPage, type ShellUser } from "../shell/nav";
import { EMPTY_DASHBOARD, FULL_DASHBOARD } from "./sample-dashboard";

type Search = Record<string, string | undefined>;

const GOOGLE_USER: ShellUser = { kind: "google", name: "Tola Adeyemi", email: "tola@example.com" };

/**
 * The app shell with a static dashboard:
 * `?screen=shell&sidebar=a|b&state=full|empty` plus `user=guest|google`,
 * `model=loading|ready`, `net=offline`, `collapsed=1|0`, `page=…`.
 * The first visit defaults to a guest whose models are still loading.
 */
export function ShellPreview({ search }: { search: Search }) {
  const empty = search.state === "empty";
  const guest = search.user ? search.user === "guest" : empty;
  const loading = search.model ? search.model === "loading" : empty;
  const start = APP_NAV.find((item) => item.id === search.page)?.id ?? "dashboard";
  const [page, setPage] = useState<AppPage>(start);
  const data = empty ? EMPTY_DASHBOARD : FULL_DASHBOARD;
  const label = APP_NAV.find((item) => item.id === page)?.label;
  return (
    <AppShell
      initialCollapsed={
        search.collapsed === "1" ? true : search.collapsed === "0" ? false : undefined
      }
      model={loading ? "loading" : "ready"}
      offline={search.net === "offline"}
      onNavigate={setPage}
      page={page}
      user={guest ? { kind: "guest" } : GOOGLE_USER}
      variant={search.sidebar === "b" ? "b" : "a"}
    >
      {page === "dashboard" ? (
        <Dashboard
          data={guest && !empty ? { ...data, name: "Friend" } : data}
          hour={19}
          offline={search.net === "offline"}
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
