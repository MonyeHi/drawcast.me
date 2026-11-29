import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { decodeAudio } from "../src/narration/audio.ts";
import { findFfmpeg } from "../src/render/encode.ts";

const ffmpeg = findFfmpeg();

function folder(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "drawcast-audio-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A one-second tone at 440 Hz in the given format, made by ffmpeg. */
function tone(dir, name, ...format) {
  const file = path.join(dir, name);
  execFileSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=1", ...format, file]);
  return file;
}

test("recordings in any format ffmpeg reads become mono at the mixer's rate", { skip: !ffmpeg && "requires ffmpeg" }, async (t) => {
  const dir = folder(t);
  for (const file of [
    tone(dir, "speech.wav"),
    tone(dir, "speech-24k.wav", "-ar", "24000"),
    tone(dir, "speech.mp3"),
    tone(dir, "speech.ogg", "-c:a", "libopus"),
    tone(dir, "stereo.wav", "-ac", "2"),
  ]) {
    const { samples, sampleRate } = await decodeAudio(ffmpeg, file, 48000);
    assert.equal(sampleRate, 48000);
    // compressed formats pad the start and end a little
    assert.ok(Math.abs(samples.length - 48000) < 2400, `${path.basename(file)}: ${samples.length} samples`);
    const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
    assert.ok(peak > 0.05 && peak <= 1.01, `${path.basename(file)}: peak ${peak}`);
  }
});

test("a file without sound names itself in the error", { skip: !ffmpeg && "requires ffmpeg" }, async (t) => {
  const dir = folder(t);
  const text = path.join(dir, "notes.wav");
  writeFileSync(text, "not audio");
  await assert.rejects(decodeAudio(ffmpeg, text, 48000), /Could not read .*notes\.wav as audio/);
  const controller = new AbortController();
  controller.abort(new Error("stopped"));
  await assert.rejects(decodeAudio(ffmpeg, tone(dir, "speech.wav"), 48000, controller.signal), /stopped/);
});
