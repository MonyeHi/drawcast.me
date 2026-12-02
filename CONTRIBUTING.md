# Working on drawcast

## Build and test

Use Node.js 22.18 or newer to run the TypeScript source tests.

```sh
npm install
npm run build        # dist/cli.js and the player page in dist/player
npm test
node dist/cli.js snapshot examples/dns.drawcast.json --sheet
```

`src/player` runs in the browser and turns a script into frames. `src/narration` exports text and imports recording timings,
`src/format/check.ts` the checker, `src/math` typesets formulas, and `src/render` drives the browser
and ffmpeg.

`docs/guide.md` is the quick start printed by `drawcast guide`. `docs/format.md` supplies
`guide full` and the named topics. Give each topic a level-two heading and use level-three
headings for its subsections. `drawcast guide plots math` prints those topics in order.
Keep the workflow and reference in the CLI so installed skills can pick up changes.

## Deploy drawcast.me

The Vercel project `drawcast.me` is connected to this repository, with `site` as its root
directory and `main` as its production branch. It serves `site/public`, and its build
(`npm run build:site` from the repository root) adds two things from the source:

- `/player/`: the player page, copied from `dist/player`. Chat apps load it in the MCP App.
- `/mcp`: the MCP server for ChatGPT and Claude connectors. `site/api/mcp.js` is a Vercel Function
  that imports the server bundled from `src/mcp` into `site/api/_lib`, with the docs inside it.

The build reads files outside `site`, so the project needs "Include files outside the root directory
in the Build Step", which Vercel enables by default.

- Pushing a branch creates a preview. Vercel adds the link to the pull request. A preview's `/mcp`
  loads the player from that preview. It only works as a connector in ChatGPT or Claude when their
  servers and the chat page can reach the preview without signing in, so Vercel Authentication for
  previews (on by default) has to be off while trying it.
- Merging into `main` deploys to drawcast.me when something in `site`, `src`, `docs`, `scripts` or the
  package files has changed. The `ignoreCommand` in `site/vercel.json` skips later deployments on a
  branch when none of these has changed since that branch's last deployment.

`home.html` is the English page and `zh.html` is the Chinese page, served at `/zh`. Update both
together, along with `sitemap.xml` when a video or address changes. The design rules are in
`site/public/design.md`.

`game.html` is the ranking game, served at `/game`. Its other files are in `site/public/game`.
Video and script file names are random so they don't give the models away, and the model names
are only in `reveal.json`. To change the videos, update the list in `game.js`, `reveal.json`, and
the number and length on the start screen.

At `/`, browsers and search engines get the English page. Requests that prefer Markdown or plain
text, or don't ask for HTML, get `llms.txt`. `/` and `/llms.txt` read that file from GitHub's
`main` branch, so a preview shows the version on `main`, and edits appear after GitHub's cache
refreshes. `vercel dev` ignores this choice by request type, so check it on a preview.

To undo a release, revert its commit on `main`. Rolling back in the Vercel dashboard is faster,
but it stops new production deployments from going live until you undo the rollback.

## Publish to npm

Every PR must add a new changeset. Run `npm run changeset`, select a patch, minor, or
major bump for `drawcast`, and write a release note for users. For work with no release
impact, including docs-only changes, run `npm run changeset -- --empty`. Commit the
generated Markdown file. The **Require changeset** check runs on every pull request.

### Add the npm token to GitHub

1. Sign in to npm with an account that can publish `drawcast`. Open your profile menu,
   choose **Access Tokens**, and generate a **Granular Access Token**.
2. Give the token a name and expiration date. Under **Packages and scopes**, grant
   **Read and write** access to the `drawcast` package. Enable **Bypass two-factor
   authentication (2FA)** so GitHub Actions can publish unattended. Generate and copy the token.
3. In the GitHub repository, open **Settings > Secrets and variables > Actions**.
   Choose **New repository secret**, name it `NPM_TOKEN`, paste the token as the value,
   and select **Add secret**. [Open this repository's Actions secrets](https://github.com/drawcast-org/drawcast.me/settings/secrets/actions).
4. Before the token expires, generate a replacement, update the same GitHub secret,
   and revoke the old token in npm.

### Release a stable version

1. Each push to `main` with a pending version bump opens or updates the
   **Release Packages** PR. Review the generated changelog and version updates,
   then merge the PR when ready to publish.
2. Merging into `main` publishes the release. Once Linux, macOS, and Windows pass,
   **Publish to npm** in the merge's **Verify** run checks whether the `package.json`
   version is already on npm. If it isn't, the job builds the tarball, publishes it with
   the `latest` dist-tag, and pushes the matching `v` tag. Pushes that don't change the
   version skip publishing. Confirm with `npm view drawcast dist-tags.latest`.
3. The same job then creates the GitHub release for the `v` tag, titled `drawcast <version>`,
   with that version's section of `CHANGELOG.md` as its notes. Any push to `main` creates the
   release if it is still missing, so re-running the job after a failure is safe.

If publishing fails because the token expired, replace the secret and use **Re-run failed jobs**
on the merge's workflow run.

## How a script becomes a video

1. **Check.** The script is validated, with layout estimated from the element sizes. A `math`
   element is typeset here, by MathJax in Node, into an SVG of glyph outlines: that gives the checker
   its exact size and the LaTeX errors, and the same SVG is later handed to the browser as an image.
   MathJax is bundled into `dist/cli.js` and loaded only for a script that has a formula.
2. **Record.** Export the sentence request. The agent records the sentences with the user's TTS tool, in any audio format, and writes a result manifest.
3. **Schedule.** Import the recordings, which ffmpeg decodes to mono at 48 kHz, and resolve phrase cues against token timestamps or estimates within each measured sentence. The browser computes the full timeline once. The renderer places each clip at its step's start in a temporary PCM track.
4. **Draw and encode.** The browser renders the Excalidraw canvas, captions and pointer for each frame. Where available, WebCodecs encodes H.264 segments in parallel. Otherwise ffmpeg encodes frames from the browser. Both paths mux the same audio as AAC. `src/render/verify.ts` then reads the MP4's packet times back and fails the render if its frames, timing, size or audio differ from what was drawn. A browser-encoded file that fails is encoded again with ffmpeg.
