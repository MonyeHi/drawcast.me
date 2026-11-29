import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findFfmpeg } from "../src/render/encode.ts";
import { checkVideo, videoProblem } from "../src/render/verify.ts";

const want = { frames: 3, fps: 30, width: 1920, height: 1080, duration: 0.09 };

/** A framecrc listing as ffmpeg prints it, for a 90 kHz video track and a 48 kHz AAC track. */
function listing({ video = [[0, 3000], [3000, 3000], [6000, 3000]], audio = [[-1024, 1024], [0, 1024], [1024, 1024], [2048, 1024], [3072, 1248]], dimensions = "1920x1080" } = {}) {
  const lines = ["#tb 0: 1/90000", "#media_type 0: video", "#codec_id 0: h264", `#dimensions 0: ${dimensions}`];
  if (audio) lines.push("#tb 1: 1/48000", "#media_type 1: audio", "#codec_id 1: aac");
  for (const [pts, duration] of video) lines.push(`0, ${pts}, ${pts}, ${duration}, 100, 0x0`);
  for (const [pts, duration] of audio ?? []) lines.push(`1, ${pts}, ${pts}, ${duration}, 4, 0x0`);
  return lines.join("\n");
}

test("a file with the rendered frames, times, size and sound passes", () => {
  assert.equal(videoProblem(listing(), want), null);
  // x264 stores B-frames in decode order; what counts is when each frame is shown
  const decodeOrder = listing({ video: [[0, 3000], [6000, 3000], [3000, 3000]] });
  assert.equal(videoProblem(decodeOrder, want), null);
});

test("each way an encoded file can differ from the render is named", () => {
  // FFmpeg 8 once muxed the browser's frames about 100 s apart
  const stretched = listing({ video: [[0, 9000000], [9000000, 9000000], [18000000, 9000000]] });
  assert.match(videoProblem(stretched, want), /frame 2 is shown at 100 s instead of 0.033 s/);
  assert.match(videoProblem(listing({ video: [[0, 3000], [3000, 3000]] }), want), /2 frames, not 3/);
  assert.match(videoProblem(listing({ video: [[0, 3000], [3000, 3000], [6000, 90000]] }), want), /ends at 1.067 s instead of 0.1 s/);
  assert.match(videoProblem(listing({ dimensions: "1280x720" }), want), /1280x720, not 1920x1080/);
  assert.match(videoProblem(listing({ audio: null }), want), /no audio track/);
  assert.match(videoProblem(listing({ audio: [[0, 1024]] }), want), /audio lasts 0.021 s instead of 0.09 s/);
  assert.match(videoProblem("", want), /no video track/);
});

test("the check reads a real MP4 made by ffmpeg", async (t) => {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) return t.skip("requires ffmpeg");
  const dir = mkdtempSync(path.join(os.tmpdir(), "drawcast-verify-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "test.mp4");
  execFileSync(ffmpeg, [
    "-v", "error", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=2:duration=2", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono",
    "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file,
  ]);
  const made = { frames: 4, fps: 2, width: 160, height: 90, duration: 2 };
  assert.equal(await checkVideo(ffmpeg, file, made), null);
  assert.match(await checkVideo(ffmpeg, file, { ...made, fps: 4, frames: 4 }), /frame 2 is shown at 0.5 s instead of 0.25 s/);
});
