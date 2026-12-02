interface Props {
  message: string;
  /** When given, a button offers to try again. */
  onRetry?: () => void;
  /** What the button says. */
  actionLabel?: string;
  /** "problem" interrupts a screen reader, "note" does not. */
  kind?: "problem" | "note";
}

export function Notice({ message, onRetry, actionLabel = "Try again", kind = "problem" }: Props) {
  return (
    <div className={`notice notice--${kind}`} role={kind === "problem" ? "alert" : "note"}>
      <span>{message}</span>
      {onRetry && <button type="button" onClick={onRetry}>{actionLabel}</button>}
    </div>
  );
}
