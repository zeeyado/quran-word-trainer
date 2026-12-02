import { reciterLabel } from "../data/index";
import type { ReciterInfo } from "../data/types";

interface Props {
  reciters: readonly ReciterInfo[];
  selectedId: number;
  chapter: number;
  onSelect: (id: number) => void;
}

export function ReciterSelector({ reciters, selectedId, chapter, onSelect }: Props) {
  return (
    <select value={selectedId} onChange={(e) => onSelect(Number(e.target.value))} className="reciter-selector" aria-label="Reciter">
      {reciters.map((r) => {
        const has = r.chapters.includes(chapter);
        return (
          <option key={r.id} value={r.id} disabled={!has}>
            {reciterLabel(r)} · {r.arabic}{has ? "" : " (not for this surah)"}
          </option>
        );
      })}
    </select>
  );
}
