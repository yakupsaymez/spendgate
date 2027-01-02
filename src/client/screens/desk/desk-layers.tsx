import type { DeskRow } from "../../../contracts/desk";
import { useI18n } from "../../i18n/provider";
import { Help } from "../keys/help";
import { Palette } from "../keys/palette";
import type { Layer } from "./desk-keys";
import { periodsOf } from "./desk-model";
import { deskPaletteItems } from "./desk-palette";
import type { BandLink } from "./link-block";
import { ResendDialog } from "./resend-dialog";

type DeskLayersProps = {
  layer: Layer;
  setLayer: (layer: Layer) => void;
  rows: DeskRow[];
  row: DeskRow | null;
  submittable: boolean;
  discardable: boolean;
  uploadBlocked: boolean;
  askSubmit: () => void;
  askDiscard: () => void;
  show: (r: DeskRow) => void;
  choosePeriod: (period: string | null) => void;
  upload: () => void;
  nextJob: () => void;
  onResent: (docId: string, link: BandLink) => void;
};

/** The desk's modal layers: palette, shortcut help and the resend dialog (until Slice 30). */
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
            submittable: p.submittable,
            discardable: p.discardable,
            uploadBlocked: p.uploadBlocked,
            show: p.show,
            setPeriod: p.choosePeriod,
            periods: periodsOf(p.rows),
            open: (l) => {
              if (l === "submit") p.askSubmit();
              else if (l === "discard") p.askDiscard();
              else p.setLayer(l);
            },
            upload: p.upload,
            nextJob: p.nextJob,
          })}
          onClose={close}
        />
      )}
      {layer === "help" && <Help desk onClose={close} />}
      {layer === "resend" && row && (
        <ResendDialog
          row={row}
          onClose={close}
          onResent={(link) => {
            close();
            p.onResent(row.id, link);
          }}
        />
      )}
    </>
  );
}
