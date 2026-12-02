# Stone's Language Learns

A friendly web app for learning the **2,000 most useful words** in **Chinese (Mandarin)**, **Japanese** and **Russian**.

- **2,000 high-frequency words per language**, ordered from most to least common, in 100 lessons of 20 words.
- **Native-sounding audio** using the most natural voice your device offers (neural / "Natural" / Premium voices are picked automatically), with a slow-speed button. Drop recorded MP3s into `audio/` and they are used instead (see `audio/README.md`).
- **Flashcards with spaced repetition** (SM-2 style): words you know come back less often, words you miss come back sooner.
- **Tests**: word → meaning, meaning → word, listening, and reading (pinyin / rōmaji / transliteration), or mixed. Test studied words, a single lesson, the top 100/500, or all 2,000 as a placement check.
- **Progress tracking**: progress bar per language (learning vs mastered), per-lesson progress, daily goal, streak, XP, 4-week activity chart and test history.
- Pinyin with **tone colours**, Russian **stress marks** (е́), Japanese **kana readings**, traditional characters, JLPT/HSK levels and verb aspect pairs.
- Works **offline** once loaded (installable as an app on phone or desktop), **dark mode**, keyboard shortcuts, mobile friendly.
- No account and no tracking: progress is saved in the browser. Export/import a backup from Settings.

## Run it

It is a static site with no build step.

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

To publish it, enable **GitHub Pages** for this repository (Settings → Pages → Deploy from branch → `main` / root).

## Best audio

Audio quality depends on the voices installed on the device:

| Device | Best free voices |
| --- | --- |
| Windows / Mac desktop | **Microsoft Edge** ("Microsoft Xiaoxiao/Nanami/Svetlana Online (Natural)") or Chrome ("Google 普通话 / 日本語 / русский") |
| iPhone / iPad / Mac | Settings → Accessibility → Spoken Content → Voices → download the *Enhanced* or *Premium* voice |
| Android | Install "Speech Services by Google" and download the language's voice data |

You can choose a specific voice per language in **Settings** (★ marks natural voices).

## Word lists and licences

| Language | Source | Licence |
| --- | --- | --- |
| Chinese | HSK 1–6 words from [Complete HSK Vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary), ranked by frequency; definitions from CC-CEDICT | MIT / CC-BY-SA 4.0 |
| Japanese | JLPT N5–N3 from [open-anki-jlpt-decks](https://github.com/jamsinclair/open-anki-jlpt-decks) (based on tanos.co.uk), ordered by level then frequency | MIT / CC-BY |
| Russian | [OpenRussian.org](https://en.openrussian.org) dictionary data ([Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary)), ranked by frequency summed over every inflected form | CC-BY-SA 4.0 |
| Frequencies | OpenSubtitles counts from [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) | CC-BY-SA 4.0 |

The files in `data/` are derived from these sources and are shared under **CC-BY-SA 4.0** with the attributions above. Rebuild them with:

```bash
python3 tools/build_data.py path/to/downloaded/sources   # see the script header for the download URLs
```

## Project layout

```
index.html            app shell
css/app.css           styles (light + dark)
js/srs.js             progress storage + spaced repetition
js/speech.js          voice selection + audio playback
js/app.js             screens: home, language, flashcards, tests, word list, progress, settings
data/{zh,ja,ru}.json  2,000 words per language
tools/build_data.py   rebuilds the word lists
sw.js, manifest.webmanifest, icons/   offline + install support
```

## Ideas for next steps

1. **Pre-recorded neural audio** for all 6,000 words (e.g. Azure or Google neural TTS, or human recordings), so every device sounds equally good.
2. **Example sentences** for each word (Tatoeba, CC-BY) with audio.
3. **Accounts and cloud sync** so progress follows you across phone and computer.
4. **Speaking practice**: say the word and get feedback using speech recognition.
5. **Handwriting / stroke order** for Chinese characters and Japanese kanji.
6. **More languages** (the data format is the same for each one).
