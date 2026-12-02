import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CHAPTERS, RECITERS, chapterInfo, reciterFor, reciterInfo, reciterLabel } from "./data/index";
import { loadTimings, loadWords } from "./data/load";
import type { Timings } from "./data/types";
import { findStep } from "./lib/steps";
import { usePlayer } from "./player/usePlayer";
import { nextInStep } from "./player/player";
import type { PlayerOptions } from "./player/player";
import { useLoadable } from "./hooks/useLoadable";
import { SPEED, useSettings } from "./hooks/useSettings";
import { useTheme } from "./hooks/useTheme";
import { useKeys } from "./hooks/useKeys";
import { useWakeLock } from "./hooks/useWakeLock";
import { useOffline } from "./hooks/useOffline";
import { applyUpdate, registerServiceWorker } from "./offline";
import type { SurahFiles } from "./offline";
import { qcfFontUrl } from "./utils/qcfFont";
import { SurahSelector } from "./components/SurahSelector";
import { AyahSelector } from "./components/AyahSelector";
import { ReciterSelector } from "./components/ReciterSelector";
import { WordStage } from "./components/WordStage";
import { Transport } from "./components/Transport";
import { ModeHint, ModeSwitch } from "./components/ModeSwitch";
import { ViewSwitch } from "./components/ViewSwitch";
import { SettingsSheet } from "./components/SettingsSheet";
import { Notice } from "./components/Notice";
import { Icon } from "./components/Icon";

const PLACE_KEY = "qwt-state";

/** What is being practised. Remembered between visits together with the word reached. */
interface Place {
  chapter: number;
  /** The reciter the learner chose. Another one is used for a surah this one does not have. */
  reciter: number;
  fromVerse: number;
  /** null means to the end of the surah. */
  toVerse: number | null;
}
interface Reached { verse: number; word: number; legacyIndex: number | null }

function loadPlace(): { place: Place; reached: Reached } {
  const place: Place = { chapter: 1, reciter: RECITERS[0].id, fromVerse: 1, toVerse: null };
  const reached: Reached = { verse: 1, word: 1, legacyIndex: null };
  try {
    const raw = localStorage.getItem(PLACE_KEY);
    if (raw) {
      const o = JSON.parse(raw) as Record<string, unknown>;
      const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
      const ch = int(o.chapter), rc = int(o.reciter);
      if (ch !== null && chapterInfo(ch)) place.chapter = ch;
      if (rc !== null && reciterInfo(rc)) place.reciter = rc;
      const n = chapterInfo(place.chapter)?.verses ?? 1;
      const v = int(o.verse), w = int(o.word), f = int(o.fromVerse), t = int(o.toVerse), old = int(o.wordIndex);
      if (v !== null && v >= 1 && v <= n) { reached.verse = v; if (w !== null && w >= 1) reached.word = w; }
      else if (old !== null && old >= 0) reached.legacyIndex = old; // before 2026-12 the place was kept as a list index
      if (f !== null && f >= 1 && f <= n) place.fromVerse = f;
      if (t !== null && t >= place.fromVerse && t < n) place.toVerse = t;
    }
  } catch { /* storage refused or unreadable: start at the beginning */ }
  return { place, reached };
}

const initial = loadPlace();

export default function App() {
  const [settings, setSettings] = useSettings();
  const { preference: themePreference, resolved: resolvedTheme, setTheme } = useTheme();
  const [place, setPlace] = useState<Place>(initial.place);
  const reached = useRef<Reached>(initial.reached);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const [controlsVisible, setControlsVisible] = useState(false);

  const chapter = chapterInfo(place.chapter) ?? CHAPTERS[0];
  const reciter = reciterFor(place.reciter, chapter.id);
  const toVerse = place.toVerse ?? chapter.verses;

  const words = useLoadable(`words/${chapter.id}`, (signal) => loadWords(chapter.id, signal));
  const timing = useLoadable(`timings/${reciter.id}/${chapter.id}`, (signal) => loadTimings(reciter.id, chapter.id, signal));
  const loadedTimings = timing.value.status === "ready" ? timing.value.data : null;
  const verses = words.value.status === "ready" ? words.value.data : null;

  // where to begin when timings arrive: the word that was reached (also after a change of reciter)
  const startFor = useCallback((t: Timings): number => {
    const r = reached.current;
    if (r.legacyIndex !== null) {
      const s = t.steps[Math.min(r.legacyIndex, t.steps.length - 1)];
      reached.current = { verse: s.verse, word: s.first, legacyIndex: null };
      return s.index;
    }
    return findStep(t, r.verse, r.word);
  }, []);

  const options = useMemo<PlayerOptions>(() => ({
    mode: settings.mode,
    speed: settings.speed,
    holdMs: settings.holdSeconds * 1000,
    yourTurn: settings.yourTurn,
    repeat: settings.repeat,
    fromVerse: place.fromVerse,
    toVerse,
  }), [settings.mode, settings.speed, settings.holdSeconds, settings.yourTurn, settings.repeat, place.fromVerse, toVerse]);

  const { player, state } = usePlayer(loadedTimings, startFor, options);

  // the player's timings are used for drawing only once it holds the ones just loaded
  const timings = state.timings !== null && state.timings === loadedTimings ? loadedTimings : null;
  const step = timings ? timings.steps[state.index] ?? null : null;

  useEffect(() => {
    if (step) reached.current = { verse: step.verse, word: step.first, legacyIndex: null };
  }, [step]);

  // remember the place: when it changes, when the page is hidden, and when it closes
  const placeRef = useRef(place);
  const save = useCallback(() => {
    try {
      localStorage.setItem(PLACE_KEY, JSON.stringify({ ...placeRef.current, verse: reached.current.verse, word: reached.current.word }));
    } catch { /* not remembered, still works */ }
  }, []);
  useEffect(() => { placeRef.current = place; save(); }, [place, save]);
  useEffect(() => {
    const onHidden = () => { if (document.visibilityState === "hidden") save(); };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", save);
    return () => {
      save();
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", save);
    };
  }, [save]);

  // the cache of the old version, which read from the Quran.com API, is no longer used
  useEffect(() => {
    try { indexedDB.deleteDatabase("quran-word-trainer"); } catch { /* nothing to clean */ }
  }, []);

  useWakeLock(state.phase !== "idle");

  // what "save this surah" keeps: the audio file and the fonts of the surah's pages, as now shown
  const files = useMemo<SurahFiles | null>(() => {
    if (!timings || !verses) return null;
    const pages = [...new Set(verses.flatMap((v) => v.words.map((w) => w.page)))];
    return {
      reciter: timings.reciter,
      chapter: timings.chapter,
      audioUrl: timings.audioUrl,
      audioBytes: timings.audioBytes,
      fontUrls: pages.map((p) => qcfFontUrl(p, settings.tajweed ? "v4" : "v2", resolvedTheme)),
    };
  }, [timings, verses, settings.tajweed, resolvedTheme]);
  const offline = useOffline(files);

  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => { registerServiceWorker(() => setUpdateReady(true)); }, []);

  const changeChapter = (id: number) => {
    player.stop();
    reached.current = { verse: 1, word: 1, legacyIndex: null };
    setPlace((p) => ({ ...p, chapter: id, fromVerse: 1, toVerse: null }));
  };
  const changeReciter = (id: number) => {
    player.stop();
    setPlace((p) => ({ ...p, reciter: id }));
  };
  const changeFrom = (n: number) => setPlace((p) => ({ ...p, fromVerse: n, toVerse: p.toVerse !== null && p.toVerse < n ? n : p.toVerse }));
  const changeTo = (n: number) => setPlace((p) => ({ ...p, toVerse: n >= chapter.verses ? null : n, fromVerse: Math.min(p.fromVerse, n) }));
  const jumpToAyah = (n: number) => { if (timings) player.goTo(timings.verses[n - 1].firstStep); };

  // Focus mode ends by itself when playback reaches the end. The phone's Back button leaves it too.
  const focus = focusAt !== null && focusAt === state.finishedCount;
  const enterFocus = () => {
    setFocusAt(state.finishedCount);
    setControlsVisible(false);
    history.pushState({ qwtFocus: true }, "");
  };
  const exitFocus = () => {
    if ((history.state as { qwtFocus?: boolean } | null)?.qwtFocus) history.back();
    else setFocusAt(null);
  };
  useEffect(() => {
    const onPop = () => setFocusAt(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (!focus && (history.state as { qwtFocus?: boolean } | null)?.qwtFocus) history.back();
  }, [focus]);

  useKeys({
    toggle: () => player.toggle(),
    next: () => player.next(),
    prev: () => player.prev(),
    hear: () => player.hear(),
    focus: () => (focus ? exitFocus() : enterFocus()),
    escape: () => { if (sheetOpen) setSheetOpen(false); else if (focus) exitFocus(); },
  });

  const loadError = words.value.status === "error" ? words.value.message : timing.value.status === "error" ? timing.value.message : null;
  const retry = () => { words.retry(); timing.retry(); };
  const ready = verses !== null && timings !== null && step !== null;
  // in Read first and My pace the helpers come with the sound, so the learner reads the Arabic first
  const reveal = settings.mode === "listen" || state.heard;

  const stage = (tap: boolean) => ready ? (
    <WordStage
      chapter={chapter.id}
      verses={verses}
      step={step}
      view={settings.view}
      showVerseRef={settings.showVerseRef}
      showTransliteration={settings.showTransliteration && reveal}
      showTranslation={settings.showTranslation && reveal}
      tajweed={settings.tajweed}
      theme={resolvedTheme}
      badge={state.phase === "echo" ? "turn" : step.again ? "again" : null}
      onWord={tap ? (verse, word) => player.touch(findStep(timings, verse, word)) : undefined}
    />
  ) : loadError ? (
    <Notice message={loadError} onRetry={retry} />
  ) : (
    <p className="stage__status">Loading...</p>
  );

  const transport = (inFocus: boolean) => (
    <Transport
      mode={settings.mode}
      phase={state.phase}
      canPrev={state.index > 0}
      canNext={timings !== null && state.index < timings.steps.length - 1}
      disabled={!ready}
      goOn={settings.mode === "step" && state.heard && timings ? (nextInStep(timings, options, state.index) > state.index ? "next" : "first") : null}
      wait={state.phase === "waiting" ? { id: state.waits, ms: settings.holdSeconds * 1000 } : null}
      inFocus={inFocus}
      onPrev={() => player.prev()}
      onNext={() => player.next()}
      onToggle={() => player.toggle()}
      onHear={() => player.hear()}
      onFocus={inFocus ? exitFocus : enterFocus}
    />
  );

  const speed = (
    <label className="speed">
      <span>Speed</span>
      <input type="range" min={SPEED.min} max={SPEED.max} step={SPEED.step} value={settings.speed} onChange={(e) => setSettings({ speed: Number(e.target.value) })} />
      <output>{settings.speed}x</output>
    </label>
  );

  const wordCount = ready ? verses[step.verse - 1]?.words.length ?? 0 : 0;
  const progress = ready ? (
    <span className="progress">
      {step.last > step.first ? `Words ${step.first} to ${step.last}` : `Word ${step.first}`} of {wordCount}
      {settings.repeat !== 1 && state.phase !== "idle" ? `, round ${state.pass}${settings.repeat ? ` of ${settings.repeat}` : ""}` : ""}
      {state.buffering ? ", loading sound..." : ""}
    </span>
  ) : (
    <span className="progress">&nbsp;</span>
  );

  return (
    <>
      <div className="app" inert={focus || undefined}>
        <header className="bar">
          <h1 className="bar__title">Quran Word Trainer</h1>
          <div className="bar__row">
            <SurahSelector chapters={CHAPTERS} selected={chapter.id} onSelect={changeChapter} />
            <AyahSelector versesCount={chapter.verses} value={step?.verse ?? 1} onSelect={jumpToAyah} label="Go to ayah" disabled={!ready} />
            <ReciterSelector reciters={RECITERS} selectedId={reciter.id} chapter={chapter.id} onSelect={changeReciter} />
            <button type="button" className="icon-btn" onClick={() => setSheetOpen(true)} aria-label="Settings" title="Settings">
              <Icon name="settings" />
            </button>
          </div>
        </header>

        <main className="main">
          {!focus && stage(true)}
          {state.error && <Notice message={state.error} />}
          {updateReady && <Notice kind="note" message="A new version of the app is ready." onRetry={applyUpdate} actionLabel="Reload" />}
          {reciter.id !== place.reciter && (
            <Notice kind="note" message={`${reciterLabel(reciterInfo(place.reciter) ?? reciter)} has no timings for this surah. Playing ${reciterLabel(reciter)}.`} />
          )}
          {timings && !timings.exact && (
            <Notice kind="note" message="This recording cannot be started exactly in the middle. From the start of the surah the words are in step; after a jump they can be early or late." />
          )}
        </main>

        <footer className="foot">
          {transport(false)}
          <div className="foot__row foot__row--way">
            <ModeSwitch mode={settings.mode} onChange={(mode) => setSettings({ mode })} />
            {speed}
            <ModeHint mode={settings.mode} />
          </div>
          <div className="foot__row">
            <ViewSwitch view={settings.view} onChange={(view) => setSettings({ view })} />
            {progress}
          </div>
        </footer>
      </div>

      {focus && (
        <div className="focus" onClick={() => setControlsVisible((v) => !v)}>
          <div className="focus__stage">{stage(false)}</div>
          {!controlsVisible && <p className="focus__hint">Tap for the controls</p>}
          {controlsVisible && (
            <div className="focus__controls" onClick={(e) => e.stopPropagation()}>
              {transport(true)}
              {speed}
              {progress}
            </div>
          )}
        </div>
      )}

      <SettingsSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        settings={settings}
        onChange={setSettings}
        versesCount={chapter.verses}
        fromVerse={place.fromVerse}
        toVerse={toVerse}
        onFromVerse={changeFrom}
        onToVerse={changeTo}
        theme={themePreference}
        onTheme={setTheme}
        offline={offline}
        audioBytes={timings?.audioBytes ?? 0}
      />
    </>
  );
}
