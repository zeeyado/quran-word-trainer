# Quran Word Trainer

**[Try it live](https://zeeyado.github.io/quran-word-trainer/)**

Practice for reading Quranic Arabic. The app marks each word at the moment a reciter says it, so the shape of a word gets tied to its sound. It is made for someone who knows the letters but still reads slowly.

## How to use it

Pick a surah, press play, and choose how to practise:

- **Listen**: follow the recitation as the mark moves through the verse.
- **Read first**: each word waits in silence for you to read, then you hear it.
- **My pace**: press to hear the word, press again to go on.

Tap any word to hear it. The rest is on the page.

## Running it yourself

Needs Node 22.18 or later.

```bash
npm install
npm run dev
```

The words and their timings are files in `data/`, copied from the Quran.com API on 2026-12-02. The app calls no API. The sound comes from QuranicAudio and the page fonts from the Quran Foundation.

## License

GPL-3.0. See [LICENSE](LICENSE).
