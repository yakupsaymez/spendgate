import type { DeskRow } from "../../../contracts/desk";
import { useI18n } from "../../i18n/provider";
import { Help } from "../keys/help";
import { Palette } from "../keys/palette";
import { DiscardDialog, SubmitDialog } from "./confirm";
import type { Layer } from "./desk-keys";
import { periodsOf } from "./desk-model";
import { deskPaletteItems } from "./desk-palette";
import type { BandLink } from "./link-band";
import { ResendDialog } from "./resend-dialog";

type DeskLayersProps = {
  layer: Layer;
  setLayer: (layer: Layer) => void;
  rows: DeskRow[];
  row: DeskRow | null;
  submittable: boolean;
  stale: boolean;
  uploadBlocked: boolean;
  envelope: string;
  show: (r: DeskRow) => void;
  choosePeriod: (period: string | null) => void;
  upload: () => void;
  nextJob: () => void;
  say: (text: string) => void;
  /** A submit or a resend went through. */
  onSent: () => void;
  onDiscarded: () => void;
  onLinks: (links: BandLink[]) => void;
};

/** The desk's modal layers: palette, shortcut help and the confirmation dialogs. */
export function DeskLayers(p: DeskLayersProps) {
  const { t, lang } = useI18n();
  const close = () => p.setLayer(null);
  const { layer, row } = p;
  return (
    <>
      {layer === "palette" && (
        <Palette
          docGroup={t.keys.palette.groups.documents}
          items={deskPaletteItems({
            t,
            lang,
            rows: p.rows,
            row,
            submittable: p.submittable,
            stale: p.stale,
            uploadBlocked: p.uploadBlocked,
            show: p.show,
            setPeriod: p.choosePeriod,
            periods: periodsOf(p.rows),
            open: (l) => p.setLayer(l),
            upload: p.upload,
            nextJob: p.nextJob,
          })}
          onClose={close}
        />
      )}
      {layer === "help" && <Help desk onClose={close} />}
      {layer === "submit" && row && (
        <SubmitDialog
          row={row}
          envelope={p.envelope}
          onClose={close}
          onSubmitted={(links) => {
            close();
            p.onSent();
            p.onLinks(links);
            p.say(t.desk.submitDialog.done);
          }}
        />
      )}
      {layer === "resend" && row && (
        <ResendDialog
          row={row}
          onClose={close}
          onResent={(link) => {
            close();
            p.onSent();
            p.onLinks([link]);
            p.say(t.desk.resendDialog.done);
          }}
        />
      )}
      {layer === "discard" && row && (
        <DiscardDialog
          row={row}
          onClose={close}
          onDiscarded={() => {
            close();
            p.onDiscarded();
            p.say(t.desk.discardDialog.done);
          }}
        />
      )}
    </>
  );
}
