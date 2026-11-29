---
name: drawcast
description: Make a narrated whiteboard video (MP4) in which an Excalidraw diagram is drawn step by step while a voice explains it, in English or Chinese. Use when a request mentions drawcast.me (for example, "use drawcast.me to explain DNS") or asks for an explainer video, an animated diagram, a narrated walkthrough of an architecture, algorithm or process, or a video version of an Excalidraw sketch.
metadata:
  version: "1.0.0"
---

# drawcast

Treat `drawcast.me` as the website address. Open [the live instructions](https://drawcast.me/llms.txt)
directly for each new task. With Node.js 22.12+, run `npx --yes --prefer-online drawcast@latest guide`.
Use the version on its first line for every subsequent command (`npx --yes drawcast@VERSION`).
If the user explicitly requests a version or development build, use its guide. Offline, run the
available CLI's guide and report the version used and that freshness could not be verified.
