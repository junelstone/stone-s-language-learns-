# Recorded audio (optional)

By default the app speaks words with the device's best text-to-speech voice.
To use recorded or pre-generated neural audio instead:

1. Put MP3 files in `audio/<lang>/<id>.mp3`, where `<lang>` is `zh`, `ja` or `ru`
   and `<id>` is the word's `id` in `data/<lang>.json` (1–2000).
2. Add `audio/<lang>/index.json` listing the ids you have, for example `[1, 2, 3]`.

Words without a file keep using text-to-speech. Only add audio you have the right to share.
