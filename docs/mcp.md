# Drawcast in a chat

You are connected to Drawcast through MCP. Drawcast turns a short script into an animated whiteboard: an
Excalidraw diagram drawn step by step while captions show what is being said. It plays right in the
chat. The viewer can pause and seek, and turn on sound to hear the browser's voice read the captions.

1. Read the practice and format below. When the visual needs more, call `read_drawcast_guide` with topics, e.g. `["plots", "math"]`.
2. Write the script as a JSON object and call `show_drawcast` with it. The script is checked first. If it has errors, fix every one and call `show_drawcast` again. Fix warnings about overlap and clearance too.
3. Once it plays, tell the user in a sentence or two what the animation shows. Don't repeat the script.

Write `say` as it should sound. Give each caption one short sentence with one idea. Aim for about
35 English characters or 18 Chinese characters per sentence, including punctuation, so it fits on
one line in a narrow chat. Split longer thoughts at natural pauses. The player shows any text that
needs more room as successive one-line captions in a reserved strip at the bottom of the board.
The player fits the drawing above the strip. Images must be inline SVG (`"svg"`).
