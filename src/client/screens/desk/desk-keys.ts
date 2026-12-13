import type { DeskRow } from "../../../contracts/desk";
import { canDiscard } from "../../../domain/document";
import type { KeyAction } from "../keys/keymap";
import { moveSelection, nextPeriod, periodsOf, TAB_KEYS } from "./desk-model";

export type Layer = "palette" | "help" | "submit" | "discard" | "resend" | null;

type DeskKeyContext = {
  layer: Layer;
  setLayer: (layer: Layer) => void;
  uploadOpen: boolean;
  setUploadOpen: (update: (open: boolean) => boolean) => void;
  open: boolean;
  back: () => void;
  enter: () => void;
  select: (id: string | null, patch?: Record<string, string | null>) => void;
  ids: string[];
  selected: string | null;
  rows: DeskRow[];
  period: string | null;
  row: DeskRow | null;
  submittable: boolean;
  doNextJob: () => void;
};

/** The desk's keyboard actions (DESIGN §7): true when the key was handled. */
export function deskKeyAction(c: DeskKeyContext) {
  return (a: KeyAction): boolean => {
    if (a.kind === "palette") {
      if (c.layer === "palette") c.setLayer(null);
      else if (c.layer === null) c.setLayer("palette");
      return true;
    }
    switch (a.kind) {
      case "help":
        c.setLayer("help");
        return true;
      case "escape":
        if (c.uploadOpen) c.setUploadOpen(() => false);
        else if (c.open) c.back();
        else return false;
        return true;
      case "move":
        c.select(moveSelection(c.ids, c.selected, a.dir));
        return true;
      case "enter":
        c.enter();
        return true;
      case "tab": {
        const next = TAB_KEYS[a.index];
        if (next) c.select(null, { tab: next });
        return true;
      }
      case "nextPeriod":
        c.select(null, { p: nextPeriod(periodsOf(c.rows), c.period) });
        return true;
      case "upload":
        c.setUploadOpen((v) => !v);
        return true;
      case "nextJob":
        c.doNextJob();
        return true;
      case "edit":
        (document.querySelector("#fix [data-fix]") as HTMLElement | null)?.focus();
        return true;
      case "save": {
        const form = document.getElementById("fix") as HTMLFormElement | null;
        const button = document.querySelector<HTMLButtonElement>('button[form="fix"]');
        if (form && button && !button.disabled) form.requestSubmit();
        return form !== null;
      }
      case "submit":
        if (c.submittable) c.setLayer("submit");
        return c.submittable;
      case "discard":
        if (c.row && canDiscard(c.row)) c.setLayer("discard");
        return c.row !== null && canDiscard(c.row);
    }
  };
}
