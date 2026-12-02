// The playback engine. Plain class, no React: it owns the audio element, the timers and the frame loop,
// and tells whoever subscribes when its small state changes.
//
// Three ways to practise:
//   listen     the recitation runs and the words follow it
//   readFirst  each word is shown in silence for a while, then its sound is played, then the next word
//   step       nothing moves by itself. The big button plays the sound of the word on screen, and the
//              word stays; pressed again, it goes on to the next word, in silence.
//
// "Your turn" (listen only): when a verse ends, the sound is held and the verse is shown again in
// silence at the pace it was recited, for the learner to say aloud. A recording that already leaves
// silence after each verse plays through that silence first, so only the missing time is added.
import type { Timings } from "../data/types";
import { lastStepOfVerse, rangeOf, stepAt, stepAtInVerse } from "../lib/steps";
import type { StepRange } from "../lib/steps";

export type Mode = "listen" | "readFirst" | "step";
export type Phase = "idle" | "playing" | "waiting" | "echo";

export interface PlayerOptions {
  mode: Mode;
  speed: number;
  /** readFirst: how long a word is shown before its sound, ms. */
  holdMs: number;
  /** listen: hold after each verse and show it again in silence. */
  yourTurn: boolean;
  /** How many times the range is played. 0 means until stopped. */
  repeat: number;
  /** Verses to practise, 1-based and inclusive. */
  fromVerse: number;
  toVerse: number;
}

export interface PlayerState {
  /** The timings the player holds. `index` always belongs to these. */
  timings: Timings | null;
  /** Step on screen. */
  index: number;
  phase: Phase;
  /** Which pass over the range is running, from 1. */
  pass: number;
  /** True once the sound of the step on screen has been started during this visit to it. */
  heard: boolean;
  buffering: boolean;
  error: string | null;
  /** Goes up by one each time the range has been played to its end. */
  finishedCount: number;
  /** Goes up by one each time a silent wait of Read first begins. */
  waits: number;
}

type Run =
  | { kind: "none" }
  | { kind: "listen" }
  | { kind: "slice"; step: number; advance: boolean }
  | { kind: "wait"; step: number }
  | { kind: "echo"; first: number; last: number; virtual: number; lastTick: number; holdAt: number; held: boolean };

/**
 * My pace: the step that "go on" shows after step `index`. Inside the chosen ayahs it is the next
 * step, and after their last one their first again. Outside them it is the next step of the surah.
 */
export function nextInStep(t: Timings, opts: Pick<PlayerOptions, "fromVerse" | "toVerse">, index: number): number {
  const r = rangeOf(t, opts.fromVerse, opts.toVerse);
  if (index >= r.first && index <= r.last) return index < r.last ? index + 1 : r.first;
  return index + 1 < t.steps.length ? index + 1 : r.first;
}

const DEFAULTS: PlayerOptions = { mode: "listen", speed: 1, holdMs: 2000, yourTurn: false, repeat: 1, fromVerse: 1, toVerse: 9999 };

export class Player {
  private listeners = new Set<() => void>();
  private state: PlayerState = { timings: null, index: 0, phase: "idle", pass: 1, heard: false, buffering: false, error: null, finishedCount: 0, waits: 0 };
  private timings: Timings | null = null;
  private opts: PlayerOptions = DEFAULTS;
  private audio: HTMLAudioElement | null = null;
  private run: Run = { kind: "none" };
  private raf = 0;
  private timer = 0;
  /** After a jump: the step that stays on screen until the audio clock has reached its start. */
  private pending: number | null = null;
  /** Step whose sound was last played right to its end, so the audio now rests just after it. */
  private leftAfter: number | null = null;
  private finished = false;
  private passesDone = 0;
  /** Verse already shown again in this pass, so it is not shown a second time. */
  private echoedVerse = 0;
  private playToken = 0;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  getState = (): PlayerState => this.state;

  private patch(p: Partial<PlayerState>): void {
    let changed = false;
    for (const k of Object.keys(p) as (keyof PlayerState)[]) if (this.state[k] !== p[k]) changed = true;
    if (!changed) return;
    this.state = { ...this.state, ...p };
    for (const fn of this.listeners) fn();
  }

  private setIndex(i: number): void {
    if (i !== this.state.index) this.patch({ index: i, heard: false });
  }

  private range(): StepRange {
    return rangeOf(this.timings!, this.opts.fromVerse, this.opts.toVerse);
  }

  // ------------------------------------------------------------------ loading and options

  /** Give the player a surah's timings (or none while they load). Stops whatever was going on. */
  load(timings: Timings | null, startIndex: number): void {
    this.halt();
    this.dropAudio();
    this.timings = timings;
    this.finished = false;
    this.passesDone = 0;
    this.echoedVerse = 0;
    const n = timings?.steps.length ?? 0;
    const index = n ? Math.min(Math.max(0, startIndex), n - 1) : 0;
    this.patch({ timings, index, phase: "idle", pass: 1, heard: false, buffering: false, error: null });
  }

  setOptions(o: PlayerOptions): void {
    const prev = this.opts;
    this.opts = o;
    if (o.speed !== prev.speed && this.audio) this.audio.playbackRate = o.speed;
    if (o.mode !== prev.mode) this.stop();
    if (o.fromVerse !== prev.fromVerse || o.toVerse !== prev.toVerse || o.repeat !== prev.repeat) {
      this.finished = false;
      this.passesDone = 0;
      this.patch({ pass: 1 });
    }
    if (!o.yourTurn && this.run.kind === "echo") this.endEcho();
  }

  destroy(): void {
    this.halt();
    this.dropAudio();
    this.patch({ phase: "idle" });
  }

  // ------------------------------------------------------------------ audio element

  private ensureAudio(): HTMLAudioElement | null {
    if (!this.timings) return null;
    if (this.audio) return this.audio;
    const a = new Audio();
    a.preload = "auto";
    // Ask for the audio as a shared resource (the audio host allows it). Firefox only plays audio
    // from another site out of the offline store when it was asked for this way.
    if (new URL(this.timings.audioUrl, location.href).origin !== location.origin) a.crossOrigin = "anonymous";
    a.src = this.timings.audioUrl;
    a.addEventListener("ended", this.onProgress);
    a.addEventListener("timeupdate", this.onProgress);
    a.addEventListener("error", this.onError);
    a.addEventListener("waiting", this.onWaiting);
    a.addEventListener("playing", this.onFlowing);
    a.addEventListener("pause", this.onFlowing);
    this.audio = a;
    return a;
  }

  private dropAudio(): void {
    const a = this.audio;
    if (!a) return;
    a.pause();
    a.removeEventListener("ended", this.onProgress);
    a.removeEventListener("timeupdate", this.onProgress);
    a.removeEventListener("error", this.onError);
    a.removeEventListener("waiting", this.onWaiting);
    a.removeEventListener("playing", this.onFlowing);
    a.removeEventListener("pause", this.onFlowing);
    a.removeAttribute("src");
    a.load();
    this.audio = null;
    this.leftAfter = null;
  }

  // The frame loop does not run in a hidden tab, but these events do, so the end of the range is still caught.
  private onProgress = (): void => { this.advance(); };
  private onWaiting = (): void => { if (this.state.phase !== "idle") this.patch({ buffering: true }); };
  private onFlowing = (): void => { this.patch({ buffering: false }); };
  private onError = (): void => {
    this.fail("The sound could not be loaded. Check the connection and press play again.");
    this.dropAudio();
  };

  private fail(message: string): void {
    this.halt();
    this.patch({ phase: "idle", buffering: false, error: message });
  }

  private startAudio(): void {
    const a = this.audio;
    if (!a) return;
    a.playbackRate = this.opts.speed;
    const token = ++this.playToken;
    const p = a.play();
    if (p) p.catch((e: unknown) => {
      if (token !== this.playToken) return;
      const name = e instanceof DOMException ? e.name : "";
      if (name === "AbortError") return; // a pause came before the sound started; nothing is wrong
      this.fail(name === "NotAllowedError" ? "The browser did not allow the sound to start. Press play again." : "The sound could not be played. Press play to try again.");
    });
  }

  /**
   * Put the audio at the start of step `i`.
   * In a file that can be started exactly anywhere this is a plain seek.
   * In one that cannot, a seek lands in the wrong place, so it is avoided whenever the audio
   * is already where it should be by having played there: at the very beginning, inside the
   * step, or resting after the step before.
   */
  private place(i: number): void {
    const a = this.audio, t = this.timings;
    if (!a || !t) return;
    const s = t.steps[i];
    if (!t.exact) {
      const now = a.currentTime * 1000;
      const nextStart = i + 1 < t.steps.length ? t.steps[i + 1].start : Infinity;
      if (i === 0 && now === 0) return;
      if (now >= s.start && now < nextStart) return;
      if (this.leftAfter !== null && this.leftAfter === i - 1) return;
    }
    a.currentTime = s.start / 1000;
  }

  // ------------------------------------------------------------------ the controls

  /** The main button. */
  toggle(): void {
    if (!this.timings || this.timings.steps.length === 0) return;
    if (this.opts.mode === "step") { this.patch({ error: null }); this.stepPress(); return; }
    if (this.state.phase !== "idle") { this.stop(); return; }
    this.patch({ error: null });
    if (this.opts.mode === "listen") this.startListen();
    else this.startReadFirst();
  }

  stop(): void {
    this.halt();
    this.patch({ phase: "idle", buffering: false });
  }

  /** Play the sound of the step on screen once. During a readFirst wait it ends the wait. */
  hear(): void {
    if (!this.timings || this.timings.steps.length === 0) return;
    if (this.run.kind === "wait") {
      const step = this.run.step;
      window.clearTimeout(this.timer);
      this.playSlice(step, true);
      return;
    }
    if (this.state.phase !== "idle") return;
    this.patch({ error: null });
    this.playSlice(this.state.index, false);
  }

  next(): void { this.goTo(this.state.index + 1); }
  prev(): void { this.goTo(this.state.index - 1); }

  goTo(index: number): void {
    const t = this.timings;
    if (!t || index < 0 || index >= t.steps.length) return;
    this.finished = false;
    this.echoedVerse = 0;
    const run = this.run;
    if (run.kind === "listen" || run.kind === "echo") {
      const a = this.audio;
      if (!a) return;
      a.currentTime = t.steps[index].start / 1000;
      this.leftAfter = null;
      this.pending = index;
      this.run = { kind: "listen" };
      this.setIndex(index);
      this.patch({ phase: "playing" });
      if (a.paused) this.startAudio();
      this.loop();
    } else if (this.opts.mode === "readFirst" && (run.kind === "wait" || (run.kind === "slice" && run.advance))) {
      window.clearTimeout(this.timer);
      this.audio?.pause();
      this.leftAfter = null;
      this.beginWait(index);
    } else {
      if (run.kind === "slice") this.stop();
      this.setIndex(index);
    }
  }

  /**
   * A tap on a word. While the recitation or Read first runs, it goes on from that word.
   * Otherwise the word is shown and its sound is played once.
   */
  touch(index: number): void {
    const t = this.timings;
    if (!t || index < 0 || index >= t.steps.length) return;
    const running = this.state.phase !== "idle" && this.opts.mode !== "step";
    this.goTo(index);
    if (!running) this.hear();
  }

  // ------------------------------------------------------------------ listen

  private startListen(): void {
    const r = this.range();
    let i = this.state.index;
    if (this.finished || i < r.first || i > r.last) {
      i = r.first;
      this.passesDone = 0;
      this.patch({ pass: 1 });
    }
    this.finished = false;
    this.echoedVerse = 0;
    if (!this.ensureAudio()) return;
    this.setIndex(i);
    this.place(i);
    this.pending = i;
    this.run = { kind: "listen" };
    this.patch({ phase: "playing" });
    this.startAudio();
    this.loop();
  }

  private beginEcho(verse: number): void {
    const t = this.timings!;
    const span = t.verses[verse - 1];
    const first = span.firstStep, last = first + span.stepCount - 1;
    const r = this.range();
    // the sound may run on through any silence the recording leaves, up to the next verse
    const holdAt = last < r.last ? t.steps[last + 1].start : t.steps[last].end;
    this.echoedVerse = verse;
    this.run = { kind: "echo", first, last, virtual: t.steps[first].start, lastTick: performance.now(), holdAt, held: false };
    this.setIndex(first);
    this.patch({ phase: "echo" });
  }

  private endEcho(): void {
    const t = this.timings, a = this.audio, run = this.run;
    if (!t || !a || run.kind !== "echo") return;
    this.run = { kind: "listen" };
    if (run.last >= this.range().last) { this.passEnd(); return; }
    const next = run.last + 1;
    this.pending = next;
    this.setIndex(next);
    this.patch({ phase: "playing" });
    if (t.exact) a.currentTime = t.steps[next].start / 1000;
    if (a.paused) this.startAudio();
  }

  private passEnd(): void {
    const t = this.timings!;
    this.passesDone++;
    this.echoedVerse = 0;
    if (this.opts.repeat === 0 || this.passesDone < this.opts.repeat) {
      const first = this.range().first;
      this.patch({ pass: this.passesDone + 1 });
      if (this.opts.mode === "readFirst") { this.audio?.pause(); this.leftAfter = null; this.beginWait(first); return; }
      const a = this.audio!;
      a.currentTime = t.steps[first].start / 1000;
      this.leftAfter = null;
      this.pending = first;
      this.run = { kind: "listen" };
      this.setIndex(first);
      this.patch({ phase: "playing" });
      if (a.paused) this.startAudio();
      return;
    }
    this.halt();
    this.finished = true;
    this.passesDone = 0;
    this.patch({ phase: "idle", pass: 1, buffering: false, finishedCount: this.state.finishedCount + 1 });
  }

  // ------------------------------------------------------------------ readFirst and single words

  private startReadFirst(): void {
    const r = this.range();
    let i = this.state.index;
    if (this.finished || i < r.first || i > r.last) {
      i = r.first;
      this.passesDone = 0;
      this.patch({ pass: 1 });
    }
    this.finished = false;
    const a = this.ensureAudio();
    if (!a) return;
    // Browsers only let a page start sound from a tap or key press. The first sound here comes
    // after a wait, so the audio is started and paused at once now, while the press still counts.
    if (a.paused) { const p = a.play(); if (p) p.catch(() => {}); a.pause(); }
    this.beginWait(i);
  }

  /**
   * My pace, the big button. The first press plays the sound of the word on screen, and the word stays.
   * The next press goes on to the next word in silence, also while the sound still runs.
   */
  private stepPress(): void {
    const t = this.timings!;
    const i = this.state.index;
    this.finished = false;
    if (!this.state.heard) { this.playSlice(i, false); return; }
    this.halt();
    const next = nextInStep(t, this.opts, i);
    if (next === i) { this.patch({ phase: "idle", buffering: false, heard: false }); return; } // a range of one step
    this.setIndex(next);
    this.patch({ phase: "idle", buffering: false });
  }

  private beginWait(i: number): void {
    this.setIndex(i);
    this.run = { kind: "wait", step: i };
    this.patch({ phase: "waiting", buffering: false, waits: this.state.waits + 1 });
    this.timer = window.setTimeout(() => {
      if (this.run.kind === "wait" && this.run.step === i) this.playSlice(i, true);
    }, this.opts.holdMs);
  }

  private playSlice(i: number, advance: boolean): void {
    if (!this.ensureAudio()) return;
    this.setIndex(i);
    this.place(i);
    this.leftAfter = null;
    this.run = { kind: "slice", step: i, advance };
    this.patch({ phase: "playing", heard: true });
    this.startAudio();
    this.loop();
  }

  // ------------------------------------------------------------------ the clock

  private halt(): void {
    window.clearTimeout(this.timer);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.playToken++;
    this.audio?.pause();
    // the audio only stays "resting after a step" if nothing has moved it since
    const k = this.run.kind;
    if (k === "listen" || k === "slice" || k === "echo") this.leftAfter = null;
    this.run = { kind: "none" };
    this.pending = null;
  }

  private loop(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    this.raf = 0;
    this.advance();
    const k = this.run.kind;
    if (k === "listen" || k === "slice" || k === "echo") this.raf = requestAnimationFrame(this.frame);
  };

  /** Look at the audio clock and do whatever is due. Safe to call at any time. */
  private advance(): void {
    const a = this.audio, t = this.timings, run = this.run;
    if (!a || !t) return;
    const ms = a.currentTime * 1000;

    if (run.kind === "listen") {
      if (this.pending !== null && ms >= t.steps[this.pending].start) this.pending = null;
      const r = this.range();
      const cur = this.state.index;
      if (this.opts.yourTurn && this.pending === null && cur >= r.first && cur <= r.last) {
        const verse = t.steps[cur].verse;
        if (this.echoedVerse !== verse && (ms >= t.steps[lastStepOfVerse(t, cur)].end || a.ended)) { this.beginEcho(verse); return; }
      }
      const idx = this.pending !== null ? this.pending : stepAt(t.steps, ms);
      if (ms >= t.steps[r.last].end || idx > r.last || a.ended) { this.passEnd(); return; }
      this.setIndex(idx);
      return;
    }

    if (run.kind === "slice") {
      if (ms < t.steps[run.step].end && !a.ended) return;
      a.pause();
      this.leftAfter = run.step;
      if (!run.advance) { this.run = { kind: "none" }; this.patch({ phase: "idle", buffering: false }); return; }
      if (run.step + 1 > this.range().last) { this.run = { kind: "none" }; this.passEnd(); return; }
      this.beginWait(run.step + 1);
      return;
    }

    if (run.kind === "echo") {
      const now = performance.now();
      run.virtual += (now - run.lastTick) * this.opts.speed;
      run.lastTick = now;
      if (!run.held && (ms >= run.holdAt || a.ended)) { a.pause(); run.held = true; }
      if (run.virtual >= t.steps[run.last].end) { this.endEcho(); return; }
      this.setIndex(stepAtInVerse(t.steps, run.first, run.last - run.first + 1, run.virtual));
    }
  }
}
