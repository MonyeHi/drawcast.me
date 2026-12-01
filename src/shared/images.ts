/** Pictures a script makes from its own text: axes, and images given as inline SVG. No files are read. */
import { axesImageKey, axesSvg } from "./axes.ts";
import { imageKey, type Script } from "./types.ts";

function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/svg+xml;base64,${btoa(text)}`;
}

/** Each generated picture as a data URL, keyed as the player looks it up. */
export function generatedImages(script: Script): Record<string, string> {
  const images: Record<string, string> = {};
  for (const step of script.steps) for (const action of step.do ?? []) {
    for (const el of [action.add ?? []].flat()) {
      if (el.type === "axes") images[axesImageKey(el.id)] = svgDataUrl(axesSvg(el));
      if (el.type === "image" && el.svg !== undefined) images[imageKey(el)] = svgDataUrl(el.svg);
    }
  }
  return images;
}
