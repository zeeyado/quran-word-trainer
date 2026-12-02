import type { CSSProperties } from "react";
import type { Mode, Phase } from "../player/player";
import { Icon } from "./Icon";

interface Props {
  mode: Mode;
  phase: Phase;
  canPrev: boolean;
  canNext: boolean;
  disabled: boolean;
  /** Read first: the silent wait that is running now. `id` is different for every wait. */
  wait: { id: number; ms: number } | null;
  inFocus: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onHear: () => void;
  onFocus: () => void;
}

/**
 * One row, the main button in the middle: hear this word, previous word, the main button, next word, focus mode.
 * The main button is all a session needs. In My pace it plays the word and the next word then waits.
 * Used on the page and in focus mode.
 */
export function Transport({ mode, phase, canPrev, canNext, disabled, wait, inFocus, onPrev, onNext, onToggle, onHear, onFocus }: Props) {
  const busy = phase !== "idle";
  const mainLabel = busy
    ? mode === "step" ? "Stop" : "Pause"
    : mode === "listen" ? "Play" : mode === "readFirst" ? "Start: each word first, then its sound" : "Hear this word, then go on to the next";
  const hearLabel = phase === "waiting" ? "Hear it now" : "Hear this word once";
  const focusLabel = inFocus ? "Leave focus mode" : "Focus mode";

  return (
    <div className="transport" role="group" aria-label="Playback">
      <button
        type="button"
        className="round round--side"
        onClick={onHear}
        disabled={disabled || (phase !== "idle" && phase !== "waiting")}
        aria-label={hearLabel}
        title={`${hearLabel} (R)`}
      >
        <Icon name="sound" />
      </button>
      <button type="button" className="round" onClick={onPrev} disabled={disabled || !canPrev} aria-label="Previous word" title="Previous word (Left arrow)">
        <Icon name="prev" />
      </button>
      <button type="button" className="round round--main" onClick={onToggle} disabled={disabled} aria-label={mainLabel} title={`${mainLabel} (Space)`}>
        <Icon name={busy ? "pause" : "play"} />
        {wait && (
          // the ring fills while the word waits in silence; the sound comes when it is full
          <svg className="ring" key={wait.id} viewBox="0 0 36 36" style={{ "--wait": `${wait.ms}ms` } as CSSProperties} aria-hidden="true" focusable="false">
            <circle cx="18" cy="18" r="16.75" pathLength="100" />
          </svg>
        )}
      </button>
      <button type="button" className="round" onClick={onNext} disabled={disabled || !canNext} aria-label="Next word" title="Next word (Right arrow)">
        <Icon name="next" />
      </button>
      <button type="button" className="round round--side" onClick={onFocus} disabled={disabled && !inFocus} aria-label={focusLabel} title={`${focusLabel} (${inFocus ? "Escape" : "F"})`}>
        <Icon name={inFocus ? "close" : "expand"} />
      </button>
    </div>
  );
}
