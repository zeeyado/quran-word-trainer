import type { Mode, Phase } from "../player/player";
import { Icon } from "./Icon";

interface Props {
  mode: Mode;
  phase: Phase;
  canPrev: boolean;
  canNext: boolean;
  disabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onHear: () => void;
}

/** Previous word, the main button, next word, and "hear this word". Used on the page and in focus mode. */
export function Transport({ mode, phase, canPrev, canNext, disabled, onPrev, onNext, onToggle, onHear }: Props) {
  const busy = phase !== "idle";
  const mainLabel = busy
    ? mode === "step" ? "Stop" : "Pause"
    : mode === "listen" ? "Play" : mode === "readFirst" ? "Start: each word first, then its sound" : "Hear this word";
  const mainIcon = busy ? "pause" : mode === "step" ? "sound" : "play";

  return (
    <div className="transport" role="group" aria-label="Playback">
      <button type="button" className="round" onClick={onPrev} disabled={disabled || !canPrev} aria-label="Previous word" title="Previous word (Left arrow)">
        <Icon name="prev" />
      </button>
      <button type="button" className="round round--main" onClick={onToggle} disabled={disabled} aria-label={mainLabel} title={`${mainLabel} (Space)`}>
        <Icon name={mainIcon} />
      </button>
      <button type="button" className="round" onClick={onNext} disabled={disabled || !canNext} aria-label="Next word" title="Next word (Right arrow)">
        <Icon name="next" />
      </button>
      {mode !== "step" && (
        <button
          type="button"
          className="round round--side"
          onClick={onHear}
          disabled={disabled || (phase !== "idle" && phase !== "waiting")}
          aria-label={phase === "waiting" ? "Hear it now" : "Hear this word once"}
          title={`${phase === "waiting" ? "Hear it now" : "Hear this word once"} (R)`}
        >
          <Icon name="sound" />
        </button>
      )}
    </div>
  );
}
