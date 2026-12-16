import { securityHeaders } from "./security.js";
import packageJson from "../package.json" with { type: "json" };
import { LACUERDA_HOSTS, songUrl, webProvider } from "../src/web-sources.js";
const MAX_BYTES = 3 * 1024 * 1024;
const GENERIC_ERROR = "No se pudo descargar la canción.";
const TIMEOUT_ERROR = "La web ha tardado demasiado. Vuelve a intentarlo.";
/** Fixed copy that the client can translate; raw errors stay out of responses and logs. */
class ImportError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "ImportError";
    this.publicMessage = message;
    this.code = options?.code;
  }
}
export function publicImportError(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError")
    return TIMEOUT_ERROR;
  if (typeof error?.publicMessage === "string") return error.publicMessage;
  return GENERIC_ERROR;
}
export async function fetchSongPage(value, fetcher = fetch) {
  let url;
  try {
    url = songUrl(value);
  } catch {
    throw new ImportError(
      "Usa un enlace HTTPS de LaCuerda, AcordesWeb, TusAcordes, Chordie o Ultimate Guitar.",
    );
  }
  const signal = AbortSignal.timeout(18000);
  for (let redirects = 0; redirects <= 4; redirects++) {
    const response = await fetcher(url.href, {
      redirect: "manual",
      signal,
      headers: {
        Accept: "text/html, text/plain;q=0.9",
        "User-Agent": `Chordleaf/${packageJson.version} (song import)`,
      },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      if (!response.headers.get("location"))
        throw new ImportError("La web devolvió una redirección incompleta.");
      let next;
      try {
        next = songUrl(new URL(response.headers.get("location"), url).href);
      } catch {
        throw new ImportError(
          "Usa un enlace HTTPS de LaCuerda, AcordesWeb, TusAcordes, Chordie o Ultimate Guitar.",
        );
      }
      url = next;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      // Datacenter ranges are often blocked by the source site; pasting the
      // lyrics by hand is the reliable path there.
      if ([403, 429].includes(response.status))
        throw new ImportError(
          `La web bloquea las descargas desde servidores (HTTP ${response.status}). Copia la letra y pégala en el editor.`,
          { code: response.status === 403 ? "SOURCE_FORBIDDEN" : undefined },
        );
      throw new ImportError(
        `La web no permite descargar esta canción (HTTP ${response.status}). Prueba otro enlace o importa un archivo.`,
      );
    }
    const contentType = response.headers.get("content-type") || "";
    if (
      !contentType.includes("text/html") &&
      !(LACUERDA_HOSTS.has(url.hostname) && contentType.includes("text/plain"))
    ) {
      await response.body?.cancel();
      throw new ImportError("El enlace no es una página de acordes.");
    }
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_BYTES)
          throw new ImportError(
            "La página es demasiado grande para importarla.",
          );
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    const bytes = Buffer.concat(chunks);
    const charset =
      contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] || "utf-8";
    let html = new TextDecoder(charset).decode(bytes);
    // Some legacy chord sites mislabel latin-1 bytes as UTF-8. Trust the
    // charset declared inside the page only when the header decoding failed.
    if (html.includes("\uFFFD")) {
      const declared = bytes
        .subarray(0, 4096)
        .toString("latin1")
        .match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
      if (declared && declared.toLowerCase() !== charset.toLowerCase()) {
        try {
          html = new TextDecoder(declared).decode(bytes);
        } catch {
          /* Unknown declared charset: keep the header decoding. */
        }
      }
    }
    return {
      url: url.href,
      html,
      contentType: contentType.split(";")[0].trim().toLowerCase(),
    };
  }
  throw new ImportError(
    "La web redirige demasiadas veces. Copia el enlace final de la canción.",
  );
}
/** Per-client sliding window. Memory is per process, so on serverless hosts it
 * only slows bursts that reach one instance; platform WAF rules stay the real
 * limit. */
export function createRateLimiter({
  limit = 30,
  windowMs = 10 * 60 * 1000,
  maxClients = 5000,
  now = Date.now,
} = {}) {
  const clients = new Map();
  return function take(key) {
    const time = now();
    const recent = (clients.get(key) || []).filter((t) => time - t < windowMs);
    if (recent.length >= limit) {
      clients.set(key, recent);
      return Math.ceil((recent[0] + windowMs - time) / 1000);
    }
    recent.push(time);
    clients.delete(key);
    clients.set(key, recent);
    if (clients.size > maxClients) clients.delete(clients.keys().next().value);
    return 0;
  };
}
const importLimit = createRateLimiter();
function clientKey(req) {
  const headers = req.headers || {};
  // Forwarded addresses are only trusted where the platform overwrites them.
  const forwarded =
    process.env.VERCEL || process.env.CHORDLEAF_TRUST_PROXY === "true"
      ? headers["x-vercel-forwarded-for"] ||
        headers["x-real-ip"] ||
        headers["x-forwarded-for"]
      : "";
  return (
    String(forwarded || "")
      .split(",")[0]
      .trim() ||
    req.socket?.remoteAddress ||
    "local"
  );
}
const MAX_LINK_BYTES = 4096;

// Vercel may have decoded text/plain already. Node and Vite expose a stream.
async function readLink(req) {
  if (Number(req.headers["content-length"]) > MAX_LINK_BYTES) return null;
  if (typeof req.body === "string" || Buffer.isBuffer(req.body))
    return Buffer.byteLength(req.body) <= MAX_LINK_BYTES
      ? req.body.toString()
      : null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += Buffer.byteLength(chunk);
    if (size > MAX_LINK_BYTES) {
      req.resume();
      return null;
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function logImportFailure(value, error) {
  let provider = "unsupported";
  try {
    provider = webProvider(songUrl(value).hostname);
  } catch {
    // Never log arbitrary hostnames or the original exception.
  }
  const reason =
    error instanceof ImportError
      ? error.code === "SOURCE_FORBIDDEN"
        ? "blocked"
        : "rejected"
      : publicImportError(error) === TIMEOUT_ERROR
        ? "timeout"
        : "network";
  console.error("[web-import]", { provider, reason });
}

export async function webImportMiddleware(req, res, next) {
  if (req.url?.split("?", 1)[0] !== "/api/import-web") return next();
  securityHeaders(res);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    res.statusCode = 405;
    res.end(JSON.stringify({ error: "Método no permitido." }));
    return;
  }
  // Public Vercel imports stay off until the operator configures WAF limits.
  const enabled =
    process.env.CHORDLEAF_WEB_IMPORT_ENABLED ??
    process.env.CHORDI_WEB_IMPORT_ENABLED;
  const feature = process.env.VITE_FEATURE_WEB_IMPORT;
  const featureEnabled =
    feature === undefined ||
    feature === "" ||
    feature.trim().toLowerCase() === "true";
  if (
    !featureEnabled ||
    enabled === "false" ||
    (process.env.VERCEL && enabled !== "true")
  ) {
    res.statusCode = 503;
    res.end(
      JSON.stringify({
        error:
          "La importación web no está disponible. Importa un archivo o pega el texto.",
      }),
    );
    return;
  }
  if (req.headers?.["sec-fetch-site"] === "cross-site") {
    res.statusCode = 403;
    res.end(
      JSON.stringify({ error: "Abre Chordleaf para importar una canción." }),
    );
    return;
  }
  if (req.url.length > 4096) {
    res.statusCode = 414;
    res.end(JSON.stringify({ error: "El enlace es demasiado largo." }));
    return;
  }
  const retryAfter = importLimit(clientKey(req));
  if (retryAfter) {
    res.statusCode = 429;
    res.setHeader("Retry-After", String(retryAfter));
    res.end(
      JSON.stringify({
        error:
          "Has hecho varias importaciones seguidas. Espera unos minutos o pega el texto de la canción.",
      }),
    );
    return;
  }
  let value;
  if (req.method === "POST") {
    if (
      req.headers?.["content-type"]?.split(";")[0].trim().toLowerCase() !==
      "text/plain"
    ) {
      res.statusCode = 415;
      res.end(JSON.stringify({ error: "Formato de enlace no admitido." }));
      return;
    }
    try {
      value = await readLink(req);
    } catch {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "No se pudo leer el enlace." }));
      return;
    }
    if (value === null) {
      res.statusCode = 413;
      res.end(JSON.stringify({ error: "El enlace es demasiado largo." }));
      return;
    }
  } else {
    // Older installed PWAs still send the link in the query string.
    value = new URL(req.url, "http://localhost").searchParams.get("url");
  }
  try {
    const data = await fetchSongPage(value);
    const body = JSON.stringify(data);
    // JSON escaping can make a 3 MiB HTML page exceed Vercel's response limit.
    if (Buffer.byteLength(body) > 4 * 1024 * 1024)
      throw new ImportError("La página es demasiado grande para importarla.");
    res.end(body);
  } catch (error) {
    logImportFailure(value, error);
    res.statusCode = 422;
    res.end(
      JSON.stringify({
        error: publicImportError(error),
        ...(error instanceof ImportError && error.code === "SOURCE_FORBIDDEN"
          ? { code: error.code }
          : {}),
      }),
    );
  }
}
