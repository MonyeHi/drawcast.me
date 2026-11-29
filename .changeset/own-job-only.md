---
"drawcast": major
---

Drawcast now does only its own job, so the tools it kept on the side are gone:

- `drawcast inspect` and the step index appended to every MP4 are removed. Instead, `render` reads its MP4 back and stops with an error if the frames, timing, size or audio differ from what was drawn; a browser-encoded file that fails is encoded again with ffmpeg. Review a video's content with `drawcast snapshot <script> --narration result.json --sheet`, or `--at <seconds>`.
- `drawcast setup`, the headless Chrome download and `DRAWCAST_HOME` are removed. Rendering uses an installed Chrome, Chromium or Edge, or the browser in `DRAWCAST_BROWSER`. Without one, the error explains how to download one with `npx @puppeteer/browsers`.
- ffmpeg comes only from the bundled `ffmpeg-static` package or `DRAWCAST_FFMPEG`. An ffmpeg on `PATH` is no longer used.
