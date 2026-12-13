import type { DeskRow } from "../../../contracts/desk";
import { useI18n } from "../../i18n/provider";
import { Help } from "../keys/help";
import { Palette } from "../keys/palette";
import { DiscardDialog, SubmitDialog } from "./confirm";
import type { Layer } from "./desk-keys";
import { periodsOf, type TabKey } from "./desk-model";
import { deskPaletteItems } from "./desk-palette";
import type { BandLink } from "./link-band";
import { ResendDialog } from "./resend-dialog";

type DeskLayersProps = {
  layer: Layer;
  setLayer: (layer: Layer) => void;
  rows: DeskRow[];
  row: DeskRow | null;
  submittable: boolean;
  envelope: string;
  show: (r: DeskRow, focusOn?: "head" | "fix" | null) => void;
  select: (id: string | null, patch?: Record<string, string | null>) => void;
  upload: () => void;
  nextJob: () => void;
  say: (text: string) => void;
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
            show: p.show,
            setTab: (k: TabKey) => p.select(null, { tab: k }),
            setPeriod: (period) => p.select(null, { p: period }),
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
            p.say(t.desk.discardDialog.done);
          }}
        />
      )}
    </>
  );
}
