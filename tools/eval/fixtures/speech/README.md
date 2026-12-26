# Speech recognition test set (SC-008, T120)

SC-008: for clearly spoken Spanish answers by Dutch learners, at least 90% of **correct** spoken
answers must be marked correct. This folder holds the 100 recordings it is measured with.

## What to record

- 100 answers to speaking exercises from `content/nl-es/` (all levels, mostly A1–B1), by at least
  5 different Dutch speakers.
- About 80 spoken **correctly** and 20 **wrongly** on purpose (a typical learner mistake), so the
  evaluation also shows how often a wrong answer would be accepted.
- Normal room, normal laptop microphone; no studio.
- Format: WAV, 16 kHz, mono, 16-bit (the app records exactly this). Any recorder works; convert with
  `ffmpeg -i in.m4a -ar 16000 -ac 1 -sample_fmt s16 r001.wav`.

## Labels

List every file in `manifest.json` next to this README:

```json
{
  "recordings": [
    {
      "file": "r001.wav",
      "exerciseId": "nl-es.A1.kennismaken.s.001",
      "spokenCorrectly": true,
      "speaker": "S1"
    }
  ]
}
```

`exerciseId` must be a speaking exercise in the content; its `answers` and `acceptAlso` are used.
Recordings are personal data: only commit them with the speakers' consent.

## Run

```
npm run eval:speech -- [--model <path to ggml model>] [--whisper <path to whisper-cli>]
```

Writes `tools/eval/out/speech-<date>.md` and `.json`: per uncertainty threshold, the share of
correct answers marked correct, the share asked to try again, and the share of wrong answers
accepted. Set `UNCERTAIN_BELOW` in `apps/server/src/services/speech/index.ts` to the chosen value.
