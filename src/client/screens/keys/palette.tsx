import { type ReactNode, useId, useState } from "react";
import { useI18n } from "../../i18n/provider";
import { Kbd } from "../../ui/controls";
import { Dialog } from "../../ui/dialog";

export type PaletteItem = {
  id: string;
  group: string;
  label: ReactNode;
  /** Text the query is matched against (invoice no, tax id, file name, command words). */
  search: string;
  side?: string;
  kbd?: string;
  run: () => void;
};

const MAX_DOCS = 8;
const fold = (s: string, lang: string) => s.toLocaleLowerCase(lang);

/**
 * ⌘K: a combobox over documents and commands (DESIGN §7.2). Arrow keys move the active option,
 * Enter runs it, Esc closes. `docGroup` items are capped and only listed once a query is typed.
 */
export function Palette({
  items,
  docGroup,
  onClose,
}: {
  items: readonly PaletteItem[];
  docGroup: string;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const p = t.keys.palette;
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const q = fold(query.trim(), lang);
  const docs = items.filter((i) => i.group === docGroup);
  const rest = items.filter((i) => i.group !== docGroup);
  const shown = [
    ...(q ? docs.filter((i) => fold(i.search, lang).includes(q)).slice(0, MAX_DOCS) : []),
    ...rest.filter((i) => !q || fold(i.search, lang).includes(q)),
  ];
  const current = Math.min(active, Math.max(shown.length - 1, 0));
  const run = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };
  const optionId = (i: number) => `${listId}-${i}`;

  return (
    <Dialog label={p.title} className="palette" onClose={onClose}>
      <input
        className="pl-q"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={shown.length ? optionId(current) : undefined}
        aria-label={p.input}
        placeholder={p.input}
        autoComplete="off"
        spellCheck={false}
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const n = shown.length || 1;
            setActive((current + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
          } else if (e.key === "Enter") {
            e.preventDefault();
            run(shown[current]);
          }
        }}
      />
      <div className="pl-list" id={listId} role="listbox" aria-label={p.title}>
        {shown.length === 0 && <p className="pl-g">{p.empty}</p>}
        {shown.map((item, i) => (
          <div key={item.id}>
            {item.group !== shown[i - 1]?.group && (
              <p className="pl-g" aria-hidden="true">
                {item.group}
              </p>
            )}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the combobox input owns the keyboard. */}
            <div
              id={optionId(i)}
              role="option"
              aria-selected={i === current}
              tabIndex={-1}
              onClick={() => run(item)}
              onMouseMove={() => setActive(i)}
            >
              <span className="pl-l">{item.label}</span>
              {item.side && <span className="pl-s">{item.side}</span>}
              {item.kbd && <Kbd>{item.kbd}</Kbd>}
            </div>
          </div>
        ))}
      </div>
      <p className="pl-f" aria-hidden="true">
        {p.footer}
      </p>
    </Dialog>
  );
}
