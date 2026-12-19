import { normalizeChord } from "./music.js";

// Strip colour notes and alternate basses, retaining the basic harmony.
export function guitarChord(label) {
  if (label === "N") return label;
  const clean = normalizeChord(label).split("/")[0];
  const parts = /^([A-G][#b]?)(.*)$/.exec(clean);
  if (!parts) return label;
  const [, root, quality] = parts;
  if (quality.includes("sus2")) return root + "sus2";
  if (quality.includes("sus")) return root + "sus4";
  if (/^(dim|m7b5|mb5)/.test(quality)) return root + "dim";
  if (quality.startsWith("aug") || quality.includes("#5")) return root + "aug";
  if (quality === "5") return root + "5";
  return root + (/^m(?!aj)/.test(quality) ? "m" : "");
}
