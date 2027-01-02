import { useId } from "react";
import { useI18n } from "../../i18n/provider";
import { Button } from "../../ui/controls";
import { Dialog } from "../../ui/dialog";
import { modKey } from "../frame";

type Row = [keys: string[], what: string];

/** "?": every shortcut of DESIGN §7.3, grouped by where it works. */
export function Help({ onClose, desk }: { onClose: () => void; desk: boolean }) {
  const { t } = useI18n();
  const h = t.keys.help;
  const id = useId();
  const groups: [string, Row[]][] = [
    [
      h.anywhere,
      [
        [[modKey("K")], h.palette],
        [["?"], h.help],
        [["Esc"], h.escape],
      ],
    ],
    [
      h.list,
      [
        [["↑", "↓"], desk ? h.rowMove : h.move],
        [["↵"], desk ? h.rowEnter : h.enter],
        ...(desk
          ? ([
              [["⇧ D"], h.period],
              [["U"], h.upload],
              [["N"], h.nextJob],
            ] as Row[])
          : []),
      ],
    ],
    ...(desk
      ? ([
          [
            h.doc,
            [
              [["E"], h.edit],
              [[modKey("↵")], h.save],
              [["S"], h.submit],
              [["⌫"], h.discard],
            ],
          ],
        ] as [string, Row[]][])
      : []),
  ];
  return (
    <Dialog labelledBy={id} className="help" onClose={onClose}>
      <div className="hp-in">
        <div className="hp-top">
          <h2 id={id}>{h.title}</h2>
          <Button small kbd="Esc" onClick={onClose}>
            {t.common.actions.close.label}
          </Button>
        </div>
        <div className="hp-g">
          {groups.map(([title, rows]) => (
            <section key={title}>
              <h3>{title}</h3>
              <dl>
                {rows.map(([keys, what]) => (
                  <div key={what} className="hp-row">
                    <dt>
                      {keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <p className="mute">{h.note}</p>
      </div>
    </Dialog>
  );
}
