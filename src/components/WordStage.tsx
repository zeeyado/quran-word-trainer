import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import type { Step, Verse } from "../data/types";
import type { View } from "../hooks/useSettings";
import { useQcfFonts } from "../hooks/useQcfFonts";
import { qcfFontFamily } from "../utils/qcfFont";
import { sideInk } from "../utils/ink";
import type { FontVariant, ResolvedTheme } from "../utils/qcfFont";

interface Props {
  chapter: number;
  verses: Verse[];
  step: Step;
  /** "word": only the word being said. "context": with its neighbours. "verse": the whole verse with the word marked. */
  view: View;
  showVerseRef: boolean;
  showTransliteration: boolean;
  showTranslation: boolean;
  tajweed: boolean;
  theme: ResolvedTheme;
  /** "turn": the learner's turn to say the verse. "again": the reciter went back and is saying these words again. */
  badge: "turn" | "again" | null;
  /** A tap on a word. Left out where a tap means something else (focus mode). */
  onWord?: (verse: number, word: number) => void;
}

interface Token {
  id: string;
  verse: number;
  /** Word position in the verse, or 0 for the verse-end mark. */
  pos: number;
  code: string;
  page: number;
  /** Real Arabic text: shown until the page font is there, and what a copy gives. */
  text: string;
}

/**
 * How the words are laid out.
 * "plain": the word alone, as large as fits. Nothing scrolls and nothing is cut.
 * "line": one line of text that moves under a fixed middle; the marked word stands in the middle.
 * "scroll": lines in a box that scrolls when they do not fit (a whole verse, or a step of many words).
 */
type Layout = "plain" | "line" | "scroll";

/** Neighbours on each side when a step of many words is shown as a block in the "context" view. */
const NEIGHBOURS = 2;
/**
 * Words on each side of the marked one in the moving line of the "context" view. The line is at most 20
 * times its font size wide (CSS), half of it 10. Eight words in a row with their gaps are nowhere in the
 * Quran narrower than 13.9 (measured in both drawings of the page fonts), so a word joins the line beyond
 * its edge, out of sight.
 */
const AROUND = 8;
const DIGITS = "٠١٢٣٤٥٦٧٨٩";
const endMarkText = (n: number) => "۝" + String(n).replace(/\d/g, (d) => DIGITS[Number(d)]);
const NOWHERE: ReadonlyMap<string, number> = new Map();

export function WordStage({ chapter, verses, step, view, showVerseRef, showTransliteration, showTranslation, tajweed, theme, badge, onWord }: Props) {
  // every word and verse-end mark of the surah, in reading order
  const { tokens, firstOfVerse } = useMemo(() => {
    const tokens: Token[] = [];
    const firstOfVerse: number[] = [];
    for (const v of verses) {
      firstOfVerse.push(tokens.length);
      v.words.forEach((w, i) => tokens.push({ id: `${v.number}:${i + 1}`, verse: v.number, pos: i + 1, code: w.code, page: w.page, text: w.text }));
      if (v.end) tokens.push({ id: `${v.number}:end`, verse: v.number, pos: 0, code: v.end.code, page: v.end.page, text: endMarkText(v.number) });
    }
    firstOfVerse.push(tokens.length);
    return { tokens, firstOfVerse };
  }, [verses]);

  const base = firstOfVerse[step.verse - 1] ?? 0;
  const a = base + step.first - 1, b = base + step.last - 1; // tokens of the words being said
  const count = b - a + 1;
  const size = count === 1 ? "one" : count <= 3 ? "few" : "many";
  const layout: Layout = view === "verse" || size === "many" ? "scroll" : view === "context" ? "line" : "plain";

  let from = a, to = b;
  if (view === "context") {
    const n = layout === "line" ? AROUND : NEIGHBOURS;
    from = Math.max(0, a - n);
    to = Math.min(tokens.length - 1, b + n);
  }
  if (view === "verse") { from = base; to = (firstOfVerse[step.verse] ?? tokens.length) - 1; }
  const shown = tokens.slice(from, to + 1);

  const variant: FontVariant = tajweed ? "v4" : "v2";
  const pages = [...new Set(shown.map((t) => t.page))].sort((x, y) => x - y);
  const fontReady = useQcfFonts(pages, variant, theme, step.index);

  const box = useRef<HTMLDivElement>(null);
  const lines = useRef<HTMLDivElement>(null);
  /** What the last placing left behind, for the next one to go on from. */
  const placed = useRef<{ layout: Layout; key: string; at: ReadonlyMap<string, number>; target: number } | null>(null);

  // Puts the words where they belong once they are laid out. Runs after every render and when the stage
  // changes size. `glide`: whether a move may be shown as a move (not when the stage was resized).
  const place = useEffectEvent((glide: boolean) => {
    const boxEl = box.current, line = lines.current;
    if (!boxEl || !line) return;
    const before = placed.current?.layout === layout ? placed.current : null;
    const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    // leftovers of another layout
    if (layout === "scroll" && line.style.transform) line.style.transform = "";
    if (layout !== "line" && line.style.transition) line.style.transition = "";
    if (layout !== "scroll" && (boxEl.scrollTop || boxEl.scrollLeft)) { boxEl.scrollTop = 0; boxEl.scrollLeft = 0; }
    boxEl.style.removeProperty("--fit");

    if (layout === "plain") {
      // A word shown alone is placed by its ink, which may reach beyond its box (see utils/ink): it is set
      // smaller when the ink is wider than the stage, by just as much as it takes (the widest word of the
      // Quran is 6.1 times the font size), and moved so that the ink stands in the middle of the stage.
      const stage = boxEl.parentElement;
      if (line.style.transform) line.style.transform = "";
      if (stage) {
        const cs = getComputedStyle(boxEl);
        const room = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const inkOf = () => {
          let lo = Infinity, hi = -Infinity;
          for (const el of line.querySelectorAll<HTMLElement>(".w")) {
            const r = el.getBoundingClientRect(), es = getComputedStyle(el);
            if (r.width === 0) continue; // nothing of it is shown
            const size = parseFloat(es.fontSize);
            // before its page font has come, a word is plain text: its box stands for its ink
            const ink = el.classList.contains("w--plain") ? null : sideInk(el.style.fontFamily, el.textContent ?? "");
            lo = Math.min(lo, ink ? r.left + parseFloat(es.paddingLeft) - ink.left * size : r.left);
            hi = Math.max(hi, ink ? r.right - parseFloat(es.paddingRight) + ink.right * size : r.right);
          }
          return { lo, hi };
        };
        let ink = inkOf();
        if (room > 0 && ink.hi - ink.lo > room) {
          boxEl.style.setProperty("--fit", String(Math.floor((room / (ink.hi - ink.lo)) * 1000) / 1000));
          ink = inkOf();
        }
        const sr = stage.getBoundingClientRect();
        const off = sr.left + stage.clientLeft + stage.clientWidth / 2 - (ink.lo + ink.hi) / 2;
        if (Number.isFinite(off) && Math.abs(off) >= 0.5) line.style.transform = `translateX(${off}px)`;
      }
      placed.current = { layout, key: "", at: NOWHERE, target: 0 };
      return;
    }

    if (layout === "scroll") {
      // keep the word being said in the middle of a verse that is longer than the box
      const key = `${chapter}:${step.verse}:${view}`;
      const el = line.querySelector<HTMLElement>(".w--current");
      let top = 0;
      if (el && boxEl.scrollHeight > boxEl.clientHeight) {
        const br = boxEl.getBoundingClientRect(), er = el.getBoundingClientRect();
        const middle = br.top + boxEl.clientTop + boxEl.clientHeight / 2;
        top = Math.max(0, Math.min(boxEl.scrollHeight - boxEl.clientHeight, boxEl.scrollTop + (er.top + er.bottom) / 2 - middle));
        // the same place as last time is left alone: a glide under way goes on, and a reader who scrolled ahead is not pulled back
        const same = before?.key === key && Math.abs(top - before.target) < 1;
        if (!same) boxEl.scrollTo({ top, behavior: glide && !calm && before?.key === key ? "smooth" : "auto" });
      }
      placed.current = { layout, key, at: NOWHERE, target: top };
      return;
    }

    // "line": the middle of the marked word (or words) goes on the middle of the box. The line starts at the
    // middle of the box (CSS), so it is moved back by where the marked word stands in it.
    const lr = line.getBoundingClientRect();
    const at = new Map<string, number>();
    let lo = Infinity, hi = -Infinity, first = "";
    for (const el of line.querySelectorAll<HTMLElement>(".w")) {
      const r = el.getBoundingClientRect();
      const mid = (r.left + r.right) / 2 - lr.left; // a word is enlarged about its middle, which stays where it is
      const id = el.dataset.word ?? "";
      at.set(id, mid);
      if (el.classList.contains("w--current")) {
        if (!first) first = id;
        lo = Math.min(lo, mid - el.offsetWidth / 2);
        hi = Math.max(hi, mid + el.offsetWidth / 2);
      }
    }
    if (!first) return;
    const target = -(lo + hi) / 2;
    const key = String(chapter);
    // A word that was on the line before tells how far this render moved the words along the line
    // (words came and went at its ends, or a page font arrived and changed widths).
    let shift: number | null = null;
    if (before?.key === key) {
      for (const id of [first, ...at.keys()]) {
        const was = before.at.get(id), is = at.get(id);
        if (was !== undefined && is !== undefined) { shift = is - was; break; }
      }
    }
    placed.current = { layout, key, at, target };
    if (before && shift !== null && Math.abs(shift) < 0.25 && Math.abs(target - before.target) < 0.25) return; // nothing moved: a glide under way goes on
    const now = new DOMMatrixReadOnly(getComputedStyle(line).transform).m41;
    line.style.transition = "none";
    if (shift !== null && glide && !calm && Math.abs(now - shift - target) >= 0.5) {
      line.style.transform = `translateX(${now - shift}px)`; // where the words were on screen a moment ago
      void line.offsetWidth;
      line.style.transition = ""; // from there the line glides (the time is in the CSS)
      line.style.transform = `translateX(${target}px)`;
    } else {
      line.style.transform = `translateX(${target}px)`;
      void line.offsetWidth;
      line.style.transition = "";
    }
  });

  useLayoutEffect(() => { place(true); });
  useEffect(() => {
    const stage = box.current?.parentElement;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(() => place(false));
    watcher.observe(stage);
    return () => watcher.disconnect();
  }, []);

  // a copy gives real Arabic text, not the glyph codes of the page font
  const onCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const sel = window.getSelection();
    if (!sel) return;
    const parts: string[] = [];
    e.currentTarget.querySelectorAll<HTMLElement>("[data-text]").forEach((el) => {
      if (sel.containsNode(el, true)) parts.push(el.dataset.text ?? "");
    });
    if (parts.length === 0) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", parts.join(" "));
  };

  // a tap on a word; a drag that selected text is not a tap, and the verse-end mark is not a word
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onWord) return;
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-word]") : null;
    const sel = window.getSelection();
    if (!el || (sel && !sel.isCollapsed)) return;
    const [verse, word] = (el.dataset.word ?? "").split(":").map(Number);
    if (word > 0) onWord(verse, word);
  };

  const cells = shown.map((t, i) => {
    const index = from + i;
    const current = index >= a && index <= b;
    const ready = fontReady(t.page);
    const cls = `w${current ? " w--current" : " w--dim"}${t.pos === 0 ? " w--end" : ""}${ready ? "" : " w--plain"}`;
    return (
      <span
        key={t.id}
        className={cls}
        data-text={t.text}
        data-word={`${t.verse}:${t.pos}`}
        role="img"
        aria-label={t.text}
        style={ready ? { fontFamily: `"${qcfFontFamily(t.page, variant, theme)}"` } : undefined}
      >
        {ready ? t.code : t.text}
      </span>
    );
  });
  // where lines wrap, a verse-end mark stays on the line of the last word: the two are never broken apart
  const content: ReactNode[] = [];
  for (let i = 0; i < shown.length; i++) {
    if (layout !== "line" && shown[i].pos !== 0 && shown[i + 1]?.pos === 0) {
      content.push(<span key={`${shown[i].id}+`} className="nb">{cells[i]}{cells[i + 1]}</span>);
      i++;
    } else content.push(cells[i]);
  }

  const words = verses[step.verse - 1]?.words.slice(step.first - 1, step.last) ?? [];

  return (
    <div className={onWord ? "stage stage--tap" : "stage"} data-view={view} data-size={size}>
      <div className="stage__top">
        {showVerseRef && <span className="stage__ref">{chapter}:{step.verse}</span>}
        {badge === "turn" && <span className="badge badge--turn">Your turn: say it aloud</span>}
        {badge === "again" && <span className="badge">said again</span>}
      </div>

      <div className="stage__arabic" data-layout={layout} ref={box} onCopy={onCopy} onClick={onClick}>
        <div className="stage__lines" dir="rtl" lang="ar" ref={lines}>
          {content}
        </div>
      </div>

      {showTransliteration && <div className="stage__transliteration">{words.map((w) => w.translit).filter(Boolean).join(" ")}</div>}
      {showTranslation && <div className="stage__translation">{words.map((w) => w.meaning).filter(Boolean).join(" ")}</div>}
    </div>
  );
}
