/**
 * After encoding, the MP4 is read back without decoding it: its packet times must show the video that
 * was rendered. Encoders and ffmpeg builds have each got this wrong before, and a player shows such a
 * file without complaint, so the render checks rather than trusting it.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export interface Rendered {
  frames: number;
  fps: number;
  width: number;
  height: number;
  /** seconds of narration and holds, which the audio track covers */
  duration: number;
}

interface Stream {
  timeBase: number;
  type?: string;
  codec?: string;
  dimensions?: string;
  packets: { pts: number; duration: number }[];
}

/** What is wrong with a framecrc listing of the file, or null when it is the video that was rendered. */
export function videoProblem(listing: string, want: Rendered): string | null {
  const streams = new Map<number, Stream>();
  const stream = (index: number) => {
    if (!streams.has(index)) streams.set(index, { timeBase: 0, packets: [] });
    return streams.get(index)!;
  };
  for (const line of listing.split(/\r?\n/)) {
    const header = /^#(\w+) (\d+):\s*(.+)$/.exec(line);
    if (header) {
      const [, key, index, value] = header;
      const s = stream(Number(index));
      if (key === "tb") {
        const [n, d] = value.split("/").map(Number);
        s.timeBase = n / d;
      } else if (key === "media_type") s.type = value.trim();
      else if (key === "codec_id") s.codec = value.trim();
      else if (key === "dimensions") s.dimensions = value.trim();
    } else if (/^\d+,/.test(line)) {
      const [index, , pts, duration] = line.split(",", 4).map(Number);
      stream(index).packets.push({ pts, duration });
    }
  }
  const video = [...streams.values()].find((s) => s.type === "video");
  const audio = [...streams.values()].find((s) => s.type === "audio");
  if (!video || !video.timeBase) return "it has no video track";
  if (video.codec !== "h264") return `its video is ${video.codec ?? "unknown"}, not H.264`;
  if (video.dimensions !== `${want.width}x${want.height}`) return `its picture is ${video.dimensions}, not ${want.width}x${want.height}`;
  if (video.packets.length !== want.frames) return `it has ${video.packets.length} frames, not ${want.frames}`;
  const frame = 1 / want.fps;
  const shown = video.packets.map((p) => ({ start: p.pts * video.timeBase, end: (p.pts + p.duration) * video.timeBase })).sort((a, b) => a.start - b.start);
  for (const [i, { start }] of shown.entries()) {
    if (Math.abs(start - i * frame) > frame / 2) return `frame ${i + 1} is shown at ${round(start)} s instead of ${round(i * frame)} s`;
  }
  const end = shown.at(-1)!.end;
  if (Math.abs(end - want.frames * frame) > frame / 2) return `the video ends at ${round(end)} s instead of ${round(want.frames * frame)} s`;
  if (!audio || !audio.timeBase || !audio.packets.length) return "it has no audio track";
  if (audio.codec !== "aac") return `its audio is ${audio.codec ?? "unknown"}, not AAC`;
  // AAC is made in packets of 1024 samples: the last one may run past the narration by part of one.
  const heard = Math.max(...audio.packets.map((p) => (p.pts + p.duration) * audio.timeBase));
  if (Math.abs(heard - want.duration) > 0.05) return `its audio lasts ${round(heard)} s instead of ${round(want.duration)} s`;
  return null;
}

const round = (seconds: number) => Number(seconds.toFixed(3));

/** Reads the packet times of `file` and returns what is wrong with it, or null. */
export async function checkVideo(ffmpeg: string, file: string, want: Rendered, signal?: AbortSignal): Promise<string | null> {
  const args = ["-nostdin", "-hide_banner", "-v", "error", "-i", file, "-map", "0:v:0?", "-map", "0:a:0?", "-c", "copy", "-f", "framecrc", "-"];
  const { stdout } = await exec(ffmpeg, args, { signal, windowsHide: true, maxBuffer: 1 << 30, encoding: "utf8" });
  return videoProblem(stdout, want);
}
