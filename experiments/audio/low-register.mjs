// Instrument a private copy of partialFeatures in memory. Keep the production
// FFT, peaks and 24 original columns untouched, also pool E1 to D#2.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
export async function instrument(temporal = false) {
  const piano = temporal === "piano";
  const url = new URL(
    "../../src/browser-audio/partials.js?low-register" +
      (piano ? "-piano" : temporal ? "-temporal" : ""),
    import.meta.url,
  );
  const hook = registerHooks({
    load(id, context, next) {
      if (id !== url.href) return next(id, context);
      let source = readFileSync(url, "utf8");
      for (const [a, b] of [
        [
          "new Float64Array(24)",
          piano
            ? "new Float64Array(44)"
            : temporal
              ? "new Float64Array(36)"
              : "new Float64Array(28)",
        ],
        [
          "const row = rows[pitch];",
          `const row = rows[pitch];
 const low = 28 + ((pitch + 8) % 12), s = peaks[low];
 row[24] += s;
 row[25] += Number(s > 0.3);
 row[26] = Math.max(row[26], s);
 row[27] += Math.min(s, peaks[low + 12]);`,
        ],
      ]) {
        assert.equal(source.split(a).length, 2);
        source = source.replace(a, b);
      }
      if (temporal) {
        const marker = "for (let pitch = 0; pitch < 12; pitch++) {";
        const observer = new URL(
          piano ? "./harmonic-peaks.mjs" : "./temporal-peaks.mjs",
          import.meta.url,
        );
        assert.equal(source.split(marker).length, 2);
        assert.equal(source.split("i % 8 === 2 ? v").length, 2);
        source =
          "import {observe} from " +
          JSON.stringify(observer.href) +
          ";\n" +
          source
            .replace(
              marker,
              "observe(peaks,rows,(t-start*rate-pad+hop/2)/Math.max(hop,(end-start)*rate-2*pad));" +
                marker,
            )
            .replace("i % 8 === 2 ? v", "i < 28 && i % 8 === 2 ? v");
      }
      return { format: "module", shortCircuit: true, source };
    },
  });
  try {
    return (await import(url)).partialFeatures;
  } finally {
    hook.deregister();
  }
}
export const partialFeatures = await instrument();
