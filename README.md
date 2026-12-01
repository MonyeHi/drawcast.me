# Drawcast

**Your coding agent, at a whiteboard.**

Ask an agent how DNS works and you get five paragraphs. Ask a person and they pick up a marker: a box
for the browser, one for the site, an arrow for the question, and they talk while they draw. Drawcast
gives your agent the marker.

The agent writes a short script of what to say and what to draw, and records the narration with the
text-to-speech you choose. Drawcast draws the diagram in step with the voice and hands you an MP4.

![A browser asks a DNS resolver for example.com, gets 93.184.216.34 back, then connects to the site](promo/dns.gif)

<sub>[examples/dns.drawcast.json](examples/dns.drawcast.json), rendered by Drawcast. The video is narrated; this GIF shows its captions.</sub>

## Try it

Give a coding agent that can run commands, such as Claude Code, Codex or Cursor, a prompt like this:

> Open https://drawcast.me/llms.txt and follow its instructions to make a one-minute whiteboard video explaining DNS.

The agent asks which voice to use, writes the script, checks the layout, records the narration and
renders the video. You need Node.js 22.12 or newer, Chrome, Chromium or Edge, and a text-to-speech
tool the agent can run, local or hosted. ffmpeg comes with Drawcast.

## What the agent writes

A script is a list of steps. Each step says a sentence and draws what the sentence is about:

```json
{
  "drawcast": 1,
  "steps": [
    {"say": "A sender prepares a message for the receiver.", "do": [
      {"at": "sender", "add": {"id": "a", "type": "rectangle", "x": 170, "y": 255, "width": 220, "height": 100, "label": "Sender", "color": "blue"}},
      {"at": "receiver", "add": {"id": "b", "type": "rectangle", "x": 890, "y": 255, "width": 220, "height": 100, "label": "Receiver", "color": "teal"}}
    ]},
    {"say": "The link carries the message across.", "do": [
      {"at": "link", "add": {"id": "link", "type": "arrow", "from": "a", "to": "b"}},
      {"at": "across", "send": "link"}
    ]}
  ]
}
```

`at` ties a drawing to a phrase. When the voice says "receiver", the receiver appears. At "across", a
dot runs along the link. The recording sets the pace, so the pictures follow the words instead of a
guessed timeline.

Scripts stay small, which matters when a model writes them. The DNS example above is 716 tokens. Its
finished canvas saved as an Excalidraw scene is 3,025 tokens, with no narration or timing in it.

## From script to video

```sh
drawcast snapshot lesson.drawcast.json --sheet
drawcast narration export lesson.drawcast.json -o request.json
# your text-to-speech records each sentence, and the agent lists the files in result.json
drawcast render lesson.drawcast.json --narration result.json -o lesson.mp4
```

1. **Preview.** `snapshot --sheet` draws every finished step in a grid, with the caption area shaded,
   so the agent can fix the layout before anything is recorded.
2. **Record.** Drawcast exports the sentences with IDs. Your text-to-speech records them in any format
   ffmpeg reads: one file per sentence, or a long take with timestamps. If it also reports when each
   word starts, the drawing lands on that word.
3. **Render.** The browser draws every frame, and encodes the video itself where it can. ffmpeg adds the
   narration. Drawcast then reads the MP4 back and stops with an error if its frames, size or sound are
   not what it drew.

Change the drawings and render again with the same recordings. Drawcast only asks for new ones when the
words change.

## Bring your own voice

Drawcast doesn't speak. Your agent uses whatever you already have: a local model, a hosted service, a
cloned voice or your own recordings. Drawcast only needs the audio files, and it measures them itself.

## What it can draw

Shapes, arrows, text, images and inline SVG in Excalidraw's hand-drawn style, with handwriting fonts for
English and Chinese. Pie charts, function plots with parameters that move, LaTeX formulas that write
themselves out, camera moves, a laser pointer, and signals that travel along arrows.

| Example | What it shows |
| --- | --- |
| [What happens when you type a URL](examples/dns.drawcast.json) | Boxes, arrows and a pointer, each cued to a phrase |
| [Why a cache helps](examples/cache.drawcast.json) | Redrawing a design, then zooming in on the part that matters |
| [二分查找](examples/binary-search.drawcast.json) | Binary search, narrated in Mandarin |
| [The Pythagorean theorem](examples/pythagoras.drawcast.json) | A proof drawn with lines and typeset formulas |
| [Why the bell curve hides a pi](examples/gaussian-integral.drawcast.json) | A derivation, formula by formula |

## Install

A single video needs no install. Agents run Drawcast through npx:

```sh
npx --yes --prefer-online drawcast@latest guide
```

To keep Drawcast around:

- **The skill**, so your agent reaches for Drawcast when you ask for a video:
  `npx -y skills add gaojude/drawcast -g -y`. `npx skills update` keeps it current.
- **The command**: `npm install -g drawcast`. npm keeps it current like any other package.

Drawcast renders in an installed Chrome, Chromium or Edge. Set `DRAWCAST_BROWSER` to use another
browser, or `DRAWCAST_FFMPEG` to use another ffmpeg than the one that comes with it.

## In ChatGPT or Claude

`drawcast mcp` runs Drawcast as a remote MCP server. Its `show_drawcast` tool checks a script and plays it
in the chat as an animated whiteboard, an MCP App in Claude and an app in ChatGPT. Nothing is installed on
the user's side and nothing is rendered on the server: the page in the chat draws the frames. Each step's
sentences show as captions, and the sound button reads them aloud with the browser's own speech synthesis.

```sh
npx drawcast mcp --port 3000 --public-url https://your-host.example
```

Add `https://your-host.example/mcp` as a custom connector. The server also serves the player page at
`/player/`, which the chat loads. To host it on a serverless platform instead, import the handler:

```js
import { createMcpHandler } from "drawcast/mcp";
// any host that serves drawcast's dist/player with CORS, e.g. a CDN copy of the npm package
export const POST = createMcpHandler({ playerBase: "https://cdn.jsdelivr.net/npm/drawcast@VERSION/dist/player/" });
```

## Learn more

`drawcast guide` prints the quick start your agent follows, and `drawcast guide full` the whole script
format. The same reference is in [docs/format.md](docs/format.md). To work on Drawcast itself, see
[CONTRIBUTING.md](CONTRIBUTING.md).

Drawcast is [MIT licensed](LICENSE). It draws with Excalidraw, typesets with MathJax, and encodes with
the browser and ffmpeg.
