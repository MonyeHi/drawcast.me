# drawcast

## 1.0.0

### Major Changes

- f5e82f3: Move voice generation out of Drawcast. Use `drawcast narration export` and your preferred TTS tool to produce WAVs and a result JSON, then pass `--narration` to render or snapshot. Remove built-in voices, MiniMax key management, speech models, and the voice, speed, and TTS command options.

## 0.7.0

### Minor Changes

- e79773b: Remove Edge TTS and narrate locally by default. Remove the edge: voice from older scripts to use the built-in English or Mandarin voice.
