import type { View } from "../hooks/useSettings";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

const VIEWS: { value: View; label: string; icon: IconName }[] = [
  { value: "verse", label: "The whole verse, the word marked", icon: "viewVerse" },
  { value: "context", label: "The word with its neighbours", icon: "viewContext" },
  { value: "word", label: "One word at a time", icon: "viewWord" },
];

/** Which words are on screen. On the page itself, because it changes what the learner practises. */
export function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="segmented segmented--icons" role="group" aria-label="Words shown">
      {VIEWS.map((v) => (
        <button key={v.value} type="button" className={view === v.value ? "active" : ""} aria-pressed={view === v.value} aria-label={v.label} title={v.label} onClick={() => onChange(v.value)}>
          <Icon name={v.icon} />
        </button>
      ))}
    </div>
  );
}
