/** Narration in and out. ffmpeg reads the recordings, so any format it can decode will do. */
import { spawn } from "node:child_process";

export interface Audio {
  samples: Float32Array;
  sampleRate: number;
}

/** The first audio stream of `file`, mixed down to mono at `sampleRate`. */
export function decodeAudio(ffmpeg: string, file: string, sampleRate: number, signal?: AbortSignal): Promise<Audio> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const args = ["-nostdin", "-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(sampleRate), "-f", "f32le", "-"];
    const child = spawn(ffmpeg, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, signal });
    const chunks: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => reject(signal?.aborted ? signal.reason : error));
    child.on("close", (code) => {
      if (signal?.aborted) return reject(signal.reason);
      if (code !== 0) return reject(new Error(`Could not read ${file} as audio: ${stderr.trim() || `ffmpeg exited with ${code}`}`));
      const bytes = Buffer.concat(chunks);
      // a fresh buffer, so that the floats are aligned
      const samples = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - (bytes.length % 4)));
      if (samples.some((s) => !Number.isFinite(s))) return reject(new Error(`${file} contains audio samples that are not numbers.`));
      resolve({ samples, sampleRate });
    });
  });
}

/** Samples as 16-bit numbers, low byte first: what ffmpeg calls `s16le`. */
export function pcm16(samples: Float32Array): Buffer {
  const buf = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  return buf;
}
