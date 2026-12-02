# Quran Word Trainer

**[Try it live](https://zeeyado.github.io/quran-word-trainer/)**

A web app for learning to read Quranic Arabic: it ties the shapes of the letters to their sounds by showing a word at the moment a reciter says it.

It is made for someone who knows the letters but still reads slowly. It also works for following a recitation and for memorising.

## Three ways to practise

| Way | What happens |
|---|---|
| Listen | The recitation runs and the words follow it. |
| Read first | Each word is shown in silence for a time you choose, then you hear it, then the next word comes. You try to read it before the sound. |
| My pace | Nothing moves by itself. You step from word to word and ask for the sound when you want it. |

With "Your turn after each verse" switched on, Listen holds the sound after every verse and shows the verse again in silence, at the reciter's pace, for you to say aloud.

## What else it does

- Shows one word, the word with its neighbours, or the whole verse with the word marked.
- Practises a range of ayahs, once, several times, or until stopped.
- Draws the words with the Madinah mushaf page fonts, with or without tajweed colours.
- Five recitations: Mishari al-Afasy (two recordings), Mahmoud Khalil al-Husary (plain and teaching), Muhammad Siddiq al-Minshawi with children.
- Speed from 0.25x to 2x.
- Transliteration and word meaning, shown with the sound in Read first and My pace, so the Arabic is read first.
- Focus mode: only the word on the screen.
- Keyboard: Space plays or pauses, Right and Left arrow move a word, R or Enter plays the word, F opens focus mode, Escape closes.
- Remembers the surah, the reciter, the word you reached and all settings.
- Works without a connection: the app itself always, and any surah you save in Settings (words, fonts and sound).
- Light and dark theme.
- Copying the words gives real Arabic text.

## Running

Needs Node 22.18 or later.

```bash
npm install
npm run dev
```

Other commands:

| Command | What it does |
|---|---|
| `npm run build` | Compiles the data, checks types, builds the site into `dist/` |
| `npm test` | Compiles the data and runs the unit tests |
| `npm run lint` | Lints the code |
| `npm run data` | Compiles the data only |
| `node tests/browser/scenarios.mjs chromium` | Drives the built site in a real browser (after `npm run build`; also `webkit`, `firefox`) |

## Data

The app makes no API calls. The words and the word timings are files in this repository.

| Place | What is there |
|---|---|
| `data/source/` | Words of all 114 surahs and the word timings of 18 recitations, exactly as the Quran.com API v4 served them on 2026-12-02 |
| `data/reciters.json` | Which recitations the app offers, and which audio files are played from a local copy |
| `data/corrections.json` | Hand-made corrections to single verses, each with the measurement behind it |
| `data/REPORT.md` | What the data checks counted, written at every compile |
| `public/audio/` | Copies of three audio files that browsers could not seek in exactly |
| `scripts/data/` | The pipeline: take the snapshot, read the audio headers, make the source files, compile them |
| `scripts/sw-template.js` | The service worker; the build writes it to `dist/sw.js` with the list of app files |

`npm run data` turns `data/source/` into the files the app loads (`public/data/`, not in git) and stops with an error if a check fails. It runs before `npm run dev`, `npm run build` and `npm test`.

The rules that turn raw timings into what is shown are in [src/lib/timeline.ts](src/lib/timeline.ts), with the reasons and the measurements behind them.

The audio is played from QuranicAudio (`download.quranicaudio.com`), except the three local copies. The page fonts come from the Quran Foundation CDN (`verses.quran.foundation`).

## License

GPL-3.0. See [LICENSE](LICENSE).
