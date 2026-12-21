import { build } from "vite";
import { fileURLToPath } from "node:url";
export async function browserBundle() {
  const [bundle] = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL("./voicing.mjs", import.meta.url)),
        name: "voicing",
        formats: ["iife"],
      },
    },
  });
  return bundle.output[0].code;
}
