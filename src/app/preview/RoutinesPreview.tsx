import { useState } from "react";
import { RoutineCreated } from "../routines/RoutineCreated";
import { RoutineEditor } from "../routines/RoutineEditor";
import { RoutinesPage } from "../routines/RoutinesPage";
import type { Routine, RoutineListing } from "../routines/types";
import { ConfirmDialog } from "../shell/ConfirmDialog";
import { NEW_ROUTINE, SAMPLE_NOW, SAMPLE_ROUTINES, SAMPLE_TODAY } from "./sample-routines";

type Search = Record<string, string | undefined>;

/**
 * The routines page in the preview: `page=routines` plus
 * `routines=empty`, `layout=cards`, `editor=new|edit|missing|failed|offline-task|custom`,
 * `dialog=created|delete|delete-failed` and `net=offline`. Creating,
 * editing and deleting work on the sample list, so the flow can be
 * walked through and recorded.
 */
export function RoutinesPreview({ search, empty }: { search: Search; empty: boolean }) {
  const [routines, setRoutines] = useState<readonly RoutineListing[]>(
    (search.routines ? search.routines === "empty" : empty) ? [] : SAMPLE_ROUTINES,
  );
  const sample = SAMPLE_ROUTINES[2];
  const startEditing = search.editor && search.editor !== "new" && search.editor !== "missing";
  const [editing, setEditing] = useState<RoutineListing | undefined>(
    startEditing ? withEditorState(sample, search.editor) : undefined,
  );
  const [editorOpen, setEditorOpen] = useState(Boolean(search.editor));
  const [created, setCreated] = useState<Routine | undefined>(
    search.dialog === "created" ? sample : undefined,
  );
  const [deleting, setDeleting] = useState<RoutineListing | undefined>(
    search.dialog?.startsWith("delete") ? sample : undefined,
  );

  function save(routine: Omit<Routine, "id">) {
    setEditorOpen(false);
    if (editing) {
      setRoutines(
        routines.map((item) => (item.id === editing.id ? { ...item, ...routine } : item)),
      );
      return;
    }
    const added = { ...routine, id: `new-${routines.length}` };
    setRoutines([...routines, { ...added, next: "Tomorrow, 07:00" }]);
    setCreated(added);
  }

  return (
    <>
      <RoutinesPage
        layout={search.layout === "cards" ? "cards" : "list"}
        offline={search.net === "offline"}
        onDelete={setDeleting}
        onEdit={(routine) => {
          setEditing(routine);
          setEditorOpen(true);
        }}
        onNew={() => {
          setEditing(undefined);
          setEditorOpen(true);
        }}
        routines={routines}
        today={SAMPLE_TODAY}
      />
      <RoutineEditor
        defaults={NEW_ROUTINE}
        error={search.editor === "failed" ? "Couldn't save. Check your connection." : undefined}
        example="Read one chapter"
        isOpen={editorOpen}
        key={editing?.id ?? "new"}
        maxMinutes={180}
        onDelete={() => {
          setEditorOpen(false);
          setDeleting(editing);
        }}
        onOpenChange={setEditorOpen}
        onSave={save}
        routine={editing}
        showMissing={search.editor === "missing"}
        today={SAMPLE_TODAY}
      />
      <RoutineCreated
        now={SAMPLE_NOW}
        onOpenChange={(open) => {
          if (!open) setCreated(undefined);
        }}
        routine={created}
      />
      <ConfirmDialog
        confirm="Delete routine"
        error={
          search.dialog === "delete-failed" ? "Couldn't delete. Check your connection." : undefined
        }
        isOpen={Boolean(deleting)}
        onConfirm={() => {
          setRoutines(routines.filter((item) => item.id !== deleting?.id));
          setDeleting(undefined);
        }}
        onOpenChange={(open) => {
          if (!open) setDeleting(undefined);
        }}
        title={`Delete ${deleting?.name ?? "this routine"}?`}
      >
        Its upcoming sessions go. Past activity and awards stay.
      </ConfirmDialog>
    </>
  );
}

/** The sample routine bent into the state a screenshot needs. */
function withEditorState(routine: RoutineListing | undefined, state?: string) {
  if (!routine) return undefined;
  if (state === "offline-task") {
    return { ...routine, where: "offline" as const, mode: undefined, keyNames: [] };
  }
  if (state === "custom") {
    return {
      ...routine,
      schedule: {
        ...routine.schedule,
        every: 2,
        end: { kind: "after" as const, count: 12 },
      },
    };
  }
  if (state === "ends-early") {
    return {
      ...routine,
      schedule: { ...routine.schedule, end: { kind: "on" as const, date: "2026-10-31" } },
    };
  }
  return routine;
}
