import type { Mode } from "../player/player";

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "listen", label: "Listen", hint: "The recitation runs and the words follow it" },
  { value: "readFirst", label: "Read first", hint: "Each word waits in silence, then you hear it" },
  { value: "step", label: "My pace", hint: "Each word waits for you: press play to hear it and move on" },
];

export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="segmented" role="group" aria-label="Way of practising">
      {MODES.map((m) => (
        <button key={m.value} type="button" className={mode === m.value ? "active" : ""} aria-pressed={mode === m.value} title={m.hint} onClick={() => onChange(m.value)}>
          {m.label}
        </button>
      ))}
    </div>
  );
}
