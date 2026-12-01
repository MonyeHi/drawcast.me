# Drawcast in a chat

You are connected to Drawcast through MCP. Drawcast turns a short script into an animated whiteboard: an
Excalidraw diagram drawn step by step while captions show what is being said. Here it plays in the chat
without making a video file. The viewer can turn on sound, and the browser reads the captions aloud.

1. Read the practice and format below. When the visual needs more, call `read_drawcast_guide` with topics, e.g. `["plots", "math"]`.
2. Write the script as a JSON object and call `show_drawcast` with it. The script is checked first. If it has errors, fix every one and call `show_drawcast` again. Fix warnings about overlap and clearance too.
3. Once it plays, tell the user in a sentence or two what the animation shows. Don't repeat the script.

Differences from the command-line tool the rest of this guide describes:

- There is no narration recording, snapshot or render step. Ignore instructions about text-to-speech, `result.json`, `--narration`, `snapshot`, `render` and MP4 files.
- Each step's `say` is shown as captions, timed by an estimate of how long it takes to read aloud, and read by the browser's voice when the viewer turns sound on. Write it as it should sound, and keep sentences short.
- Images must be inline SVG (`"svg"`), not files (`"src"`).
- Where the guide says to run `drawcast guide <topic>`, call `read_drawcast_guide` with that topic.

