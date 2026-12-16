import mammoth from "mammoth";
import { validateDocxArchive } from "./docx-limits.js";

self.onmessage = async ({ data }) => {
  try {
    await validateDocxArchive(data);
    const fonts = new Map();
    const result = await mammoth.convertToHtml(
      { arrayBuffer: data },
      {
        ignoreEmptyParagraphs: false,
        // Classify fonts locally. Do not fetch or load document fonts.
        transformDocument: mammoth.transforms.run((run) => {
          const name = run.font || "";
          const family =
            /mono|courier|consolas|menlo|lucida console|fixedsys/i.test(name)
              ? "mono"
              : /times|georgia|cambria$|garamond/i.test(name)
                ? "serif"
                : "sans";
          const count = run.children.reduce(
            (sum, c) => sum + (c.value?.length ?? 0),
            0,
          );
          fonts.set(family, (fonts.get(family) ?? 0) + count);
          return run;
        }),
        // The song importer reads text only. Never decode embedded images.
        convertImage: mammoth.images.imgElement(() => ({ src: "" })),
      },
    );
    if (result.value.length > 2 * 1024 * 1024)
      throw new Error("El documento Word contiene demasiado texto o formato.");
    const family = [...fonts].sort((a, b) => b[1] - a[1])[0]?.[0];
    self.postMessage({ html: result.value, family });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
