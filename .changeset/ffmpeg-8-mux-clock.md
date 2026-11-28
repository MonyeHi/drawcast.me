---
"drawcast": patch
---

Fix MP4s with a wildly wrong video duration (about 100 s per frame at 30 fps) when the browser's H.264 frames are muxed by FFmpeg 8, such as a system ffmpeg used in place of the bundled one.
