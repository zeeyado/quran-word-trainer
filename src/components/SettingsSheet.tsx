import { useEffect, useRef } from "react";
import type { ThemePreference } from "../hooks/useTheme";
import { HOLD, REPEATS } from "../hooks/useSettings";
import type { Settings, View } from "../hooks/useSettings";
import type { Offline } from "../hooks/useOffline";
import { AyahSelector } from "./AyahSelector";
import { Icon } from "./Icon";

interface Props {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  versesCount: number;
  fromVerse: number;
  toVerse: number;
  onFromVerse: (n: number) => void;
  onToVerse: (n: number) => void;
  theme: ThemePreference;
  onTheme: (t: ThemePreference) => void;
  offline: Offline;
  /** Size of this surah's audio file in bytes, 0 when not known. */
  audioBytes: number;
}

const VIEWS: { value: View; label: string }[] = [
  { value: "word", label: "One word" },
  { value: "context", label: "With neighbours" },
  { value: "verse", label: "Whole verse" },
];
const THEMES: { value: ThemePreference; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];
const repeatLabel = (n: number) => (n === 0 ? "Until stopped" : n === 1 ? "Once" : `${n} times`);

export function SettingsSheet({ open, onClose, settings, onChange, versesCount, fromVerse, toVerse, onFromVerse, onToVerse, theme, onTheme, offline, audioBytes }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const check = (key: "yourTurn" | "showVerseRef" | "showTransliteration" | "showTranslation" | "tajweed", label: string) => (
    <label className="check">
      <input type="checkbox" checked={settings[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />
      <span>{label}</span>
    </label>
  );

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label="Settings"
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="sheet__body">
        <div className="sheet__head">
          <h2>Settings</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings"><Icon name="close" /></button>
        </div>

        <section>
          <h3>What to practise</h3>
          <div className="field">
            <span>From</span>
            <AyahSelector versesCount={versesCount} value={fromVerse} onSelect={onFromVerse} label="First ayah to practise" />
            <span>to</span>
            <AyahSelector versesCount={versesCount} value={toVerse} onSelect={onToVerse} label="Last ayah to practise" />
          </div>
          <label className="field">
            <span>Play them</span>
            <select value={settings.repeat} onChange={(e) => onChange({ repeat: Number(e.target.value) })}>
              {REPEATS.map((n) => <option key={n} value={n}>{repeatLabel(n)}</option>)}
            </select>
          </label>
        </section>

        <section>
          <h3>How</h3>
          {check("yourTurn", "Your turn after each verse (Listen)")}
          <p className="hint">The sound waits while the verse is shown again in silence, at the reciter's pace, for you to say aloud.</p>
          <label className="field">
            <span>Wait before the sound (Read first)</span>
            <input
              type="range" min={HOLD.min} max={HOLD.max} step={HOLD.step} value={settings.holdSeconds}
              onChange={(e) => onChange({ holdSeconds: Number(e.target.value) })}
            />
            <output>{settings.holdSeconds} s</output>
          </label>
        </section>

        <section>
          <h3>What you see</h3>
          <div className="field">
            <span>Words shown</span>
            <div className="segmented" role="group" aria-label="Words shown">
              {VIEWS.map((v) => (
                <button key={v.value} type="button" className={settings.view === v.value ? "active" : ""} aria-pressed={settings.view === v.value} onClick={() => onChange({ view: v.value })}>
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          {check("tajweed", "Tajweed colours")}
          {check("showVerseRef", "Surah and ayah number")}
          {check("showTransliteration", "Transliteration")}
          {check("showTranslation", "Meaning of the word")}
          <p className="hint">In Read first and My pace, the transliteration and the meaning appear with the sound, not before it.</p>
          <div className="field">
            <span>Theme</span>
            <div className="segmented" role="group" aria-label="Theme">
              {THEMES.map((t) => (
                <button key={t.value} type="button" className={theme === t.value ? "active" : ""} aria-pressed={theme === t.value} onClick={() => onTheme(t.value)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section>
          <h3>Without a connection</h3>
          {offline.state.status === "unsupported" ? (
            <p className="hint">This browser cannot keep files for use without a connection.</p>
          ) : (
            <>
              <p className="hint">
                Keep this surah with this reciter on this device: words, fonts and the sound{audioBytes > 0 ? ` (about ${(audioBytes / 1e6).toFixed(1)} MB)` : ""}.
              </p>
              <div className="field">
                {offline.state.status === "saving" ? (
                  <>
                    <progress value={offline.state.share} max={1} aria-label="Saving this surah" />
                    <output>{Math.round(offline.state.share * 100)}%</output>
                    <button type="button" className="btn" onClick={offline.cancel}>Cancel</button>
                  </>
                ) : offline.state.status === "saved" ? (
                  <>
                    <span>Saved on this device.</span>
                    <button type="button" className="btn" onClick={offline.remove}>Remove</button>
                  </>
                ) : (
                  <button type="button" className="btn" onClick={offline.save} disabled={offline.state.status === "checking"}>Save this surah</button>
                )}
              </div>
              {offline.state.status === "failed" && <p className="hint hint--problem" role="alert">{offline.state.message}</p>}
              {offline.count > 0 && (
                <div className="field">
                  <span>{offline.count === 1 ? "1 surah is saved in all." : `${offline.count} surahs are saved in all.`}</span>
                  <button type="button" className="btn" onClick={offline.removeAll}>Remove all</button>
                </div>
              )}
            </>
          )}
        </section>

        <section>
          <h3>Keys</h3>
          <p className="hint">Space: the big button. Right and Left arrow: next and previous word. R or Enter: hear the word once. F: focus mode. Escape: close.</p>
        </section>
      </div>
    </dialog>
  );
}
