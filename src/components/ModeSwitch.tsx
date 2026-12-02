import type { Mode } from "../player/player";

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "listen", label: "Listen", hint: "Follow the recitation. Tap a word to hear it." },
  { value: "readFirst", label: "Read first", hint: "Read each word in the silence, then hear it." },
  { value: "step", label: "My pace", hint: "Each word waits for you. Press play to hear it and move on." },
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

/** One line that says what the chosen way does. A phone shows no tooltips, so it is on the page. */
export function ModeHint({ mode }: { mode: Mode }) {
  return <p className="hint hint--mode">{MODES.find((m) => m.value === mode)?.hint}</p>;
}
