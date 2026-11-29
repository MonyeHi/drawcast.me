# Drawcast

Ask your coding agent to explain something on a whiteboard. The agent writes a short script and records the narration with your choice of text-to-speech. Drawcast draws the diagram in sync with the recording and exports an MP4.

![A frame from a Drawcast video](promo/cover.en.png)

## Make your first video

Give a coding agent with shell access a prompt like this:

> Open https://drawcast.me/llms.txt and follow its instructions to make a one-minute whiteboard video explaining DNS.

Already use another TTS model or service? Name it in your prompt. Your agent handles its setup and can reuse the recordings when you change a drawing.

Agents can start directly with Node.js 22.12 or newer:

```sh
npx --yes --prefer-online drawcast@latest guide
```

Use the printed version for the rest of the task. The guide covers writing the script, preparing the narration and rendering. [Drawcast skill](skills/drawcast/SKILL.md)

## How it works

1. The agent writes a script with sentences to narrate and drawing cues tied to phrases. It can preview the layout before recording.
2. Drawcast exports a JSON request. The agent records the sentences in any audio format ffmpeg reads and writes a result JSON matching each sentence ID to its audio. One file per sentence is enough. Longer takes can include timestamps.
3. Drawcast takes the script, result JSON and recordings, calculates the timeline, writes the video and checks it.

```sh
drawcast narration export lesson.drawcast.json -o request.json
# The agent uses your TTS tool to produce result.json and its recordings.
drawcast render lesson.drawcast.json --narration result.json -o lesson.mp4
```

For a global CLI, run `npm install -g drawcast`. To keep the skill in your agent between sessions, run `npx -y skills add gaojude/drawcast -g -y`. Rendering uses an installed Chrome, Chromium or Edge, or the browser in `DRAWCAST_BROWSER`. The ffmpeg it needs comes with the package; set `DRAWCAST_FFMPEG` to use another.

Read `drawcast guide` for authoring and `drawcast guide narration` for the TTS handoff. [Example scripts](examples) · [Format reference](docs/format.md) · [Contributing](CONTRIBUTING.md)

Drawcast is MIT licensed. The player uses Excalidraw and MathJax. Encoding uses ffmpeg as a separate program through ffmpeg-static. [License](LICENSE)
