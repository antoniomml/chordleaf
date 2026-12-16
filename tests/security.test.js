import test from "node:test";
import assert from "node:assert/strict";
import {
  createSong,
  songMetadata,
  MAX_FILE_BYTES,
  MAX_TEXT_LENGTH,
} from "../src/song-state.js";
import { importFile, importText } from "../src/files.js";
import handler from "../api/import-web.js";

function response() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}
test("storage cannot inject IDs, numeric fields or arbitrary shape properties", () => {
  const song = createSong({
    id: '\" onclick=\"alert(1)',
    text: null,
    title: {},
    capo: Infinity,
    chordShapes: {
      C: { frets: [0, 3, 2, 0, 1, 0], star: "<img>", unwanted: 1 },
      D: { frets: ["<img>", 0, 0, 0, 0, 0] },
    },
    chordStickers: [{ x: 0, y: 0, width: 100, page: -1, chords: "all" }],
  });
  assert.match(song.id, /^[a-zA-Z0-9-]+$/);
  assert.equal(song.text, "");
  assert.equal(song.title, "");
  assert.equal(song.capo, 0);
  assert.deepEqual(song.chordShapes, {
    C: { frets: [0, 3, 2, 0, 1, 0], star: false },
  });
  assert.deepEqual(song.chordStickers, []);
  assert.doesNotThrow(() => createSong(null));
});
test("valid legacy data and original song text are preserved", () => {
  const text = "a".repeat(MAX_TEXT_LENGTH + 1);
  assert.equal(createSong({ text }).text, text);
  assert.equal(songMetadata(null).chordStickers.length, 0);
  assert.equal(
    importText(
      '{chordi: {"chordShapes":{"C":{"frets":[0,3,2,0,1,0]}}}}\n[C]Legacy',
      "Legacy",
    ).chordShapes.C.frets.join(","),
    "0,3,2,0,1,0",
  );
});
test("oversized imports are rejected before file decoding", async () => {
  await assert.rejects(importFile({ size: MAX_FILE_BYTES + 1 }), /10 MiB/);
  assert.throws(
    () => importText("a".repeat(MAX_TEXT_LENGTH + 1), "Large"),
    /50.000/,
  );
});
test("Vercel adapter rejects unsupported methods and applies security headers", async () => {
  const res = response();
  await handler({ url: "/api/import-web", method: "PUT", headers: {} }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "GET, POST");
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.match(res.headers["Content-Security-Policy"], /script-src 'self'/);
  assert.match(
    res.headers["Content-Security-Policy"],
    /media-src 'self' blob:/,
  );
});
test("web imports require explicit activation on Vercel", async () => {
  const previous = {
    VERCEL: process.env.VERCEL,
    CHORDLEAF_WEB_IMPORT_ENABLED: process.env.CHORDLEAF_WEB_IMPORT_ENABLED,
    VITE_FEATURE_WEB_IMPORT: process.env.VITE_FEATURE_WEB_IMPORT,
  };
  process.env.VERCEL = "1";
  delete process.env.CHORDLEAF_WEB_IMPORT_ENABLED;
  try {
    const res = response();
    await handler(
      {
        url: "/api/import-web?url=https://www.cifraclub.com/a/b/",
        method: "GET",
        headers: {},
      },
      res,
    );
    assert.equal(res.statusCode, 503);
    process.env.CHORDLEAF_WEB_IMPORT_ENABLED = "true";
    process.env.VITE_FEATURE_WEB_IMPORT = "false";
    const featureOff = response();
    await handler(
      { url: "/api/import-web", method: "GET", headers: {} },
      featureOff,
    );
    assert.equal(featureOff.statusCode, 503);
    delete process.env.VITE_FEATURE_WEB_IMPORT;
    const crossSite = response();
    await handler(
      {
        url: "/api/import-web",
        method: "GET",
        headers: { "sec-fetch-site": "cross-site" },
      },
      crossSite,
    );
    assert.equal(crossSite.statusCode, 403);
    const tooLong = response();
    await handler(
      {
        url: "/api/import-web?url=" + "x".repeat(4096),
        method: "GET",
        headers: {},
      },
      tooLong,
    );
    assert.equal(tooLong.statusCode, 414);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
test("web import rate limit blocks bursts per client and recovers", async () => {
  const { createRateLimiter } = await import("../server/web-import.js");
  let time = 0;
  const take = createRateLimiter({ limit: 2, windowMs: 1000, now: () => time });
  assert.equal(take("a"), 0);
  assert.equal(take("a"), 0);
  assert.equal(take("b"), 0);
  time = 400;
  assert.equal(take("a"), 1);
  time = 1001;
  assert.equal(take("a"), 0);
  const bounded = createRateLimiter({ limit: 1, maxClients: 2, now: () => 0 });
  bounded("x");
  bounded("y");
  bounded("z");
  assert.equal(bounded("x"), 0);
});

test("web imports accept text bodies, cap bytes and keep URLs out of error logs", async (t) => {
  const { Readable } = await import("node:stream");
  const link = "https://www.cifraclub.com/artist/private-song/?id=private";
  const logs = t.mock.method(console, "error", () => {});
  const requests = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, link);
    return new Response("<pre>Demo</pre>", {
      headers: { "content-type": "text/html" },
    });
  });
  async function post(body, headers = {}) {
    const req = Array.isArray(body) ? Readable.from(body) : { body };
    Object.assign(req, {
      method: "POST",
      url: "/api/import-web",
      headers: { "content-type": "text/plain;charset=UTF-8", ...headers },
    });
    const res = response();
    await handler(req, res);
    return res;
  }
  for (const body of [
    link,
    Buffer.from(link),
    [link.slice(0, 12), link.slice(12)],
  ]) {
    const res = await post(body);
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.parse(res.body).url, link);
  }
  assert.equal(
    (await post(link, { "content-type": "application/json" })).statusCode,
    415,
  );
  assert.equal(
    (await post(link, { "sec-fetch-site": "cross-site" })).statusCode,
    403,
  );
  assert.equal(
    (await post(link, { "content-length": "4097" })).statusCode,
    413,
  );
  assert.equal((await post("ñ".repeat(2050))).statusCode, 413);
  assert.equal((await post(["a".repeat(4096), "b"])).statusCode, 413);
  assert.equal(
    (await post("https://unsupported.invalid/private-song")).statusCode,
    422,
  );
  assert.equal(requests.mock.callCount(), 3);
  requests.mock.mockImplementation(() => {
    throw new Error(link);
  });
  const failure = await post(link);
  assert.equal(failure.statusCode, 422);
  assert.doesNotMatch(failure.body, /private-song/);
  const legacy = response();
  await handler(
    { method: "GET", url: "/api/import-web?url=" + encodeURIComponent(link) },
    legacy,
  );
  assert.equal(legacy.statusCode, 422);
  assert.deepEqual(
    logs.mock.calls.map((call) => call.arguments),
    [
      ["[web-import]", { provider: "unsupported", reason: "rejected" }],
      ["[web-import]", { provider: "cifraclub", reason: "network" }],
      ["[web-import]", { provider: "cifraclub", reason: "network" }],
    ],
  );
});
