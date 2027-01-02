import type { KeyAction } from "../keys/keymap";
import { nextPeriod } from "./desk-model";

export type Layer = "palette" | "help" | "resend" | null;

type DeskKeyContext = {
  layer: Layer;
  setLayer: (layer: Layer) => void;
  uploadOpen: boolean;
  setUploadOpen: (update: (open: boolean) => boolean) => void;
  /** No list yet, or no connection: the upload form does not open. */
  uploadBlocked: boolean;
  /** A question stands in the open row: single keys are off and Esc answers it. */
  asking: boolean;
  cancelAsk: () => void;
  askSubmit: () => boolean;
  askDiscard: () => boolean;
  /** True while a link or a request holds the row. */
  held: () => boolean;
  /** The full-screen document is on; otherwise the list, with `openId`'s row open. */
  full: boolean;
  openId: string | null;
  back: () => void;
  move: (dir: 1 | -1) => void;
  periods: readonly string[];
  period: string | null;
  choosePeriod: (period: string | null) => void;
  doNextJob: () => void;
  edit: () => void;
};

/** The desk's keyboard actions (docs/DESIGN.md §9.11): true when the key was handled. */
export function deskKeyAction(c: DeskKeyContext) {
  return (a: KeyAction): boolean => {
    if (c.asking && a.kind !== "escape" && a.kind !== "palette") return false;
    switch (a.kind) {
      case "palette":
        if (c.layer === "palette") c.setLayer(null);
        else if (c.layer === null) c.setLayer("palette");
        return true;
      case "help":
        c.setLayer("help");
        return true;
      case "escape":
        if (c.uploadOpen) c.setUploadOpen(() => false);
        else if (c.asking) c.cancelAsk();
        else if (c.full || c.openId) c.back();
        else return false;
        return true;
      case "move":
        c.move(a.dir);
        return true;
      // A row opens with its own Enter.
      case "enter":
        return false;
      case "nextPeriod":
        if (c.full) return false;
        if (!c.held()) c.choosePeriod(nextPeriod(c.periods, c.period));
        return true;
      case "upload":
        if (c.full || (c.uploadBlocked && !c.uploadOpen)) return false;
        if (!c.held()) c.setUploadOpen((v) => !v);
        return true;
      case "nextJob":
        c.doNextJob();
        return true;
      case "edit":
        c.edit();
        return true;
      case "save": {
        const form = document.getElementById("fix") as HTMLFormElement | null;
        const button = document.querySelector<HTMLButtonElement>('button[form="fix"]');
        if (form && button && !button.disabled) form.requestSubmit();
        return form !== null;
      }
      case "submit":
        return c.askSubmit();
      case "discard":
        return c.askDiscard();
    }
  };
}
