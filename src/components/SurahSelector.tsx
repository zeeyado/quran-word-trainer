import type { ChapterInfo } from "../data/types";

interface Props {
  chapters: readonly ChapterInfo[];
  selected: number;
  onSelect: (chapter: number) => void;
}

export function SurahSelector({ chapters, selected, onSelect }: Props) {
  return (
    <select value={selected} onChange={(e) => onSelect(Number(e.target.value))} className="surah-selector" aria-label="Surah">
      {chapters.map((ch) => (
        <option key={ch.id} value={ch.id}>
          {ch.id}. {ch.name} · {ch.arabic} ({ch.verses} ayat)
        </option>
      ))}
    </select>
  );
}
