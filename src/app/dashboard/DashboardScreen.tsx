/**
 * Placeholder for the dashboard (PRD 9.3), which lands with the session work.
 * The shell already provides the bar, the account menu and the content area.
 */
export function DashboardScreen() {
  return (
    <section aria-labelledby="dashboard-title" className="app-screen">
      <div className="grid gap-3">
        <h1 className="font-display text-h1 font-bold" id="dashboard-title" tabIndex={-1}>
          Dashboard
        </h1>
        <p className="text-body-l text-muted">
          Your sessions, routines and awards will live here. Starting a session arrives with the
          next batch.
        </p>
      </div>
    </section>
  );
}
