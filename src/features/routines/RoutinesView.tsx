import { useEffect, useRef, useState } from "react";
import { type RoutineApi, RoutineTooLongError, SkipNotAllowedError } from "~/lib/routines/api";
import type { Routine, RoutineSaveInput } from "~/lib/routines/routine";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import type { RoutineSessionHandoff } from "../session-setup/handoff";
import { loadCalendar } from "./calendar-loader";
import { todayInZone } from "./data";
import { newRoutineDefaults } from "./defaults";
import { RoutineCreated } from "./RoutineCreated";
import { RoutineEditor } from "./RoutineEditor";
import { RoutinesPage } from "./RoutinesPage";
import { occurrenceSetup, type RoutineRow, routineRow, sortRows } from "./rows";
import { useRoutines } from "./useRoutines";

/** How often the page's "due now" and "7 min left" move without a read. */
const TICK_MS = 15_000;

/**
 * A deleted row takes its own menu button with it, so focus would fall to
 * <body>. It moves to the next routine's menu, the one before it when the
 * last was deleted, or New routine when the list is empty.
 */
function focusAfterDelete(nextName: string | null) {
  const menu = nextName
    ? [...document.querySelectorAll<HTMLButtonElement>(".rt-row button[aria-label]")].find(
        (button) => button.getAttribute("aria-label") === `More for ${nextName}`,
      )
    : undefined;
  const fallback =
    document.querySelector<HTMLElement>(".page-empty .button") ??
    document.querySelector<HTMLElement>(".page__head .button");
  (menu ?? fallback ?? document.getElementById("routines-title"))?.focus();
}

export interface RoutinesViewProps {
  api: RoutineApi;
  /** The account's session defaults, for a new routine (PRD 9.15). */
  sessionDefaults?: Parameters<typeof newRoutineDefaults>[1];
  /** The account's recorded IANA zone (PRD 9.2). */
  timeZone: string;
  /** The trusted clock, in milliseconds. */
  now: () => number;
  /** Nothing that records a time works offline (PRD 9.18). */
  offline: boolean;
  maxMinutes: number;
  joinWindowMinutes: number;
  /** The trusted clock's sync; a test passes a no-op. */
  syncClock?: () => Promise<unknown>;
  /** Writes the hand-off and opens the session (PRD 9.11). */
  onJoined: (handoff: RoutineSessionHandoff) => void;
  /**
   * A routine was created or deleted: the awards that count routines
   * (Creature of Habit, Routine Builder) may have changed (PRD B.2, B.5).
   */
  onRoutinesChanged?: () => void;
  /** Fix the goal placeholder (previews, tests). */
  example?: string;
}

/**
 * The routines screen's behaviour: the list, the create and edit dialog,
 * the post-create dialog, the delete confirmation and the two calendar
 * actions. Pure UI lives in `RoutinesPage`, `RoutineEditor` and the dialogs;
 * this holds one action at a time, so a slow save can't be pressed twice.
 */
export function RoutinesView({
  api,
  timeZone,
  now: nowOf,
  offline,
  maxMinutes,
  joinWindowMinutes,
  syncClock,
  onJoined,
  onRoutinesChanged,
  example,
  sessionDefaults,
}: RoutinesViewProps) {
  const data = useRoutines({ api, online: !offline, syncClock });
  const [now, setNow] = useState(nowOf);
  const [editor, setEditor] = useState<{ routine?: Routine } | null>(null);
  const [created, setCreated] = useState<Routine | null>(null);
  const [deleting, setDeleting] = useState<Routine | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ next: string | null } | null>(null);
  const refreshedExpiry = useRef<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(nowOf()), TICK_MS);
    return () => clearInterval(timer);
  }, [nowOf]);

  // The clock syncs before the first read; take its time as soon as the list
  // is ready, so "due now" does not wait for the next tick.
  useEffect(() => {
    if (data.status === "ready") setNow(nowOf());
  }, [data.status, nowOf]);

  // The new list has to be on screen before focus can move into it.
  useEffect(() => {
    if (!focusTarget) return;
    setFocusTarget(null);
    focusAfterDelete(focusTarget.next);
  }, [focusTarget]);

  // The calendar chunk is not part of the page's first download, so it is
  // fetched once the list is up: a calendar file or a Google Calendar link
  // then works even if the connection drops before the menu is opened.
  useEffect(() => {
    if (offline || data.status !== "ready" || data.listings.length === 0) return;
    const timer = setTimeout(() => void loadCalendar().catch(() => undefined), 0);
    return () => clearTimeout(timer);
  }, [offline, data.status, data.listings.length]);

  // A page left open must stop saying "Now" when the join window closes.
  // The catch-up logs the miss; one refresh per expired occurrence is enough.
  useEffect(() => {
    const expired = data.listings.find(
      (listing) => listing.next !== null && now >= listing.next.joinUntil,
    );
    const id = expired?.next?.id ?? null;
    if (!id || refreshedExpiry.current === id) return;
    refreshedExpiry.current = id;
    void data.refresh();
  }, [data, now]);

  const today = todayInZone(now, timeZone);

  function openNew() {
    setSaveError(null);
    setEditor({});
  }

  function openEdit(row: RoutineRow) {
    setSaveError(null);
    setEditor({ routine: row.routine });
  }

  async function save(input: RoutineSaveInput) {
    if (!editor || offline) return;
    setBusy(true);
    setSaveError(null);
    try {
      const saved = await api.saveRoutine(input, editor.routine?.id);
      const wasNew = !editor.routine;
      setEditor(null);
      // Let the row appear behind the dialog, so closing it lands on the
      // list the user just added to, not on a stale empty page.
      await data.refresh();
      if (wasNew) {
        setCreated(saved);
        onRoutinesChanged?.();
      }
    } catch (error) {
      console.error("Dakoro couldn't save the routine.", error);
      setSaveError(
        error instanceof RoutineTooLongError
          ? error.message
          : "Couldn't save. Check your connection.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function skip(row: RoutineRow) {
    const next = row.listing.next;
    if (!next) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.skip(next);
      await data.refresh();
    } catch (error) {
      console.error("Dakoro couldn't skip the occurrence.", error);
      setActionError(
        error instanceof SkipNotAllowedError
          ? "That one has already started."
          : "Couldn't skip it. Check your connection.",
      );
      await data.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting || offline) return;
    setBusy(true);
    setDeleteError(null);
    const rows = sortRows(data.listings.map((listing) => routineRow(listing, now)));
    const index = rows.findIndex((row) => row.routine.id === deleting.id);
    const next = rows[index + 1]?.routine.name ?? rows[index - 1]?.routine.name ?? null;
    try {
      await api.deleteRoutine(deleting.id);
      setDeleting(null);
      await data.refresh();
      setFocusTarget({ next });
    } catch (error) {
      console.error("Dakoro couldn't delete the routine.", error);
      setDeleteError("Couldn't delete. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  async function calendarFile(routine: Routine) {
    setActionError(null);
    try {
      (await loadCalendar()).downloadRoutineCalendar(routine);
    } catch (error) {
      console.error("Dakoro couldn't make the calendar file.", error);
      setActionError(
        offline
          ? "Couldn't load the calendar file. It needs a connection once, then it works offline."
          : "Couldn't make the calendar file. Try again.",
      );
    }
  }

  async function googleCalendar(routine: Routine) {
    setActionError(null);
    try {
      (await loadCalendar()).openRoutineGoogleCalendar(routine);
    } catch (error) {
      console.error("Dakoro couldn't open Google Calendar.", error);
      setActionError(
        offline
          ? "Couldn't load the Google Calendar link. It needs a connection once, then it works offline."
          : "Couldn't open Google Calendar. Try again.",
      );
    }
  }

  function join(row: RoutineRow) {
    const next = row.listing.next;
    if (!next || offline) return;
    const at = nowOf();
    if (!api.canJoin(next, at)) {
      void data.refresh();
      return;
    }
    onJoined({
      occurrenceId: next.id,
      name: row.routine.name,
      setup: occurrenceSetup(next),
    });
  }

  return (
    <>
      <RoutinesPage
        actionError={actionError}
        busy={busy}
        error={data.error}
        listings={data.listings}
        now={now}
        offline={offline}
        onCalendarFile={(row) => void calendarFile(row.routine)}
        onDelete={(row) => {
          setDeleteError(null);
          setDeleting(row.routine);
        }}
        onEdit={openEdit}
        onGoogleCalendar={(row) => void googleCalendar(row.routine)}
        onJoin={join}
        onNew={openNew}
        onPrepareCalendar={() => void loadCalendar().catch(() => undefined)}
        onRetry={() => void data.refresh()}
        onSkip={(row) => void skip(row)}
        status={data.status}
      />

      <RoutineEditor
        busy={busy}
        defaults={newRoutineDefaults(today, sessionDefaults)}
        error={saveError ?? undefined}
        example={example}
        isOpen={editor !== null}
        key={editor?.routine?.id ?? "new"}
        maxMinutes={maxMinutes}
        offline={offline}
        onDelete={
          editor?.routine
            ? () => {
                setDeleteError(null);
                setDeleting(editor.routine ?? null);
                setEditor(null);
              }
            : undefined
        }
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
        onSave={(input) => void save(input)}
        routine={editor?.routine}
        today={today}
      />

      <RoutineCreated
        joinWindowMinutes={joinWindowMinutes}
        now={now}
        onCalendarFile={(routine) => void calendarFile(routine)}
        onGoogleCalendar={(routine) => void googleCalendar(routine)}
        onOpenChange={(open) => {
          if (!open) setCreated(null);
        }}
        routine={created ?? undefined}
      />

      <ConfirmDialog
        busy={busy}
        confirm="Delete routine"
        confirmDisabled={offline}
        error={
          offline
            ? "You're offline. Deleting waits until you're back online."
            : (deleteError ?? undefined)
        }
        isOpen={deleting !== null}
        onConfirm={() => void remove()}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`Delete ${deleting?.name ?? "this routine"}?`}
      >
        Its upcoming sessions go. Past activity and awards stay.
      </ConfirmDialog>
    </>
  );
}
