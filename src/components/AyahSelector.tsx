interface Props {
  versesCount: number;
  value: number;
  onSelect: (ayah: number) => void;
  label: string;
  disabled?: boolean;
}

export function AyahSelector({ versesCount, value, onSelect, label, disabled }: Props) {
  return (
    <select value={value} onChange={(e) => onSelect(Number(e.target.value))} className="ayah-selector" aria-label={label} disabled={disabled}>
      {Array.from({ length: versesCount }, (_, i) => i + 1).map((n) => (
        <option key={n} value={n}>
          Ayah {n}
        </option>
      ))}
    </select>
  );
}
