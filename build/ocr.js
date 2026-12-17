import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);

// Tesseract appends the language code and extension to a single base URL.
export function ocrPlugin() {
  const assets = new Map(
    ["spa", "eng"].map((code) => {
      const file = code + ".traineddata.gz";
      return [
        "assets/ocr-1/" + file,
        require.resolve(`@tesseract.js-data/${code}/4.0.0_best_int/${file}`),
      ];
    }),
  );
  return {
    name: "chordleaf-local-ocr",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = assets.get(req.url.slice(1));
        if (!path) return next();
        res.setHeader("Content-Type", "application/octet-stream");
        res.end(readFileSync(path));
      });
    },
    generateBundle() {
      for (const [fileName, path] of assets)
        this.emitFile({ type: "asset", fileName, source: readFileSync(path) });
    },
  };
}
