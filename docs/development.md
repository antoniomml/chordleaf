# Development

[← Back to chordleaf](../README.md) · [Architecture](architecture.md) · [Contributing](../CONTRIBUTING.md)

## Set up the environment

Use **Node.js 24 LTS** and **pnpm 12.30.1**, pinned in `package.json`. Follow the [official pnpm installation guide](https://pnpm.io/installation). `pnpm-lock.yaml` is the project's only dependency lockfile.

```sh
git clone https://github.com/antoniomml/chordleaf.git
cd chordleaf
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite, normally `http://localhost:5173`.

## Commands

| Command                 | Purpose                                                            |
| ----------------------- | ------------------------------------------------------------------ |
| `pnpm dev`              | Development server with automatic reload.                          |
| `pnpm check`            | Formatting, unit tests, production-origin build and SEO metadata.  |
| `pnpm start`            | Serve the build with security headers and the web-import endpoint. |
| `pnpm audit`            | Query the dependency advisory database.                            |
| `pnpm build`            | Static application in `dist/`.                                     |
| `pnpm preview`          | Local preview of the production build.                             |
| `pnpm test`             | Unit tests for music, harmony, layout and imports.                 |
| `pnpm test:e2e`         | Browser and automated accessibility checks; requires a server.     |
| `pnpm format`           | Format code and documentation.                                     |
| `pnpm format:check`     | Check formatting without modifying files.                          |
| `pnpm docs:screenshots` | Refresh demo screenshots and verify the introductory user flow.    |
| `pnpm pwa:icons`        | Regenerate the installable PNG icons from the logo.                |

To check the interface and exports:

```sh
pnpm exec playwright install --with-deps chromium firefox webkit
pnpm check
PORT=5173 pnpm start
# In another terminal:
pnpm test:e2e
pnpm test:compatibility
```

Browser tests primarily use Chromium, with WebKit and all-engine suites for platform-specific behavior, and write ignored files under `artifacts/`. Override the server URL with `CHORDLEAF_URL`. Public screenshots under `docs/images/` use a clean browser context without personal data.

### Repeatable document checks

The regular browser suite runs original Word, ChordPro and plain text fixtures on desktop and a phone viewport. It checks soft line breaks, tables, an instrumental intro, repeated verses, capo, forced breaks, A4 dimensions, PDF text and reimport. These fixtures run without a personal account or a mounted drive.

For a larger private set, use Node 24, install Playwright Chromium and run from the project root. Supply flat folders. Supported extensions are PDF, DOCX, TXT, CHO and ChordPro. For installed Chrome, set `CHORDLEAF_BROWSER_CHANNEL=chrome`.

```sh
pnpm test:documents --record "/path/to/PDFs" "/path/to/DOC"
pnpm test:documents "/path/to/PDFs" "/path/to/DOC"
```

For repeated runs without arguments, put `{"directories":["/path/to/PDFs","/path/to/DOC"],"channel":"chrome"}` in the ignored file `artifacts/document-check/folders.json`. The command builds the app and runs it on loopback with isolated browser contexts, service workers disabled and external browser requests blocked. Synced folders may need an internet connection to read the originals. No personal files are used by CI.

- `latest.json` contains per-file hashes, counts and review flags. Files are sorted by path with zero-based indices. Treat hashes as private. Temporary downloads are removed when the browser context closes.
- `--record` replaces `baseline.json` after a batch without hard errors. Repeat without it to check the same inputs and inspect `changes.json`. An added, renamed, missing or edited file changes the set. A changed page count, preview, text geometry, lyrics, chord sequence or review flag also returns a nonzero exit code. Compare the same browser and machine before accepting a new baseline. A change can be an intentional improvement.
- An empty or out-of-bounds page, failed conversion or difference in non-whitespace preview and PDF text is an error. Reimport compares lyrics without whitespace, ordered chords and visible header text. Image-only PDFs receive an `ocr-review` flag even on success. Compare those results with the scanned pages manually to judge transcription accuracy. Missing chords are flagged separately. A PDF is a print artifact. Save an editable project to preserve exact settings, diagrams and source.
- Formatted Word imports approximate glyph widths with local Arial or Times New Roman metrics and a 1.25 cm tab interval at 12 pt. Mammoth provides the predominant font family from explicit runs. Custom tab stops, mixed fonts and inherited styles may need manual corrections. Plain text and known fixed-width fonts keep their character columns.
- When a DOCX has a unique PDF match with identical compact text and ordered chords, `edition` reports exact matches and matches within one character. These numbers measure agreement between editions. They do not establish which arrangement is correct.
- After reopening each exported PDF, the browser selects the first editable chord over lyrics, moves it with the magnified verse guide and undoes the change. The source must match exactly after undo. The local report records `visualEdit` as false for sheets without an eligible chord.
- Compare the position of each chord before export and after reopening. The runner counts preceding characters in NFC text without whitespace, stores a hash of the positions and reports differences in `movedAnchors`. This catches shifts within words or across verses, but cannot distinguish adjacent whitespace or validate musical timing against the original performance.
- The local JSON also records type size, bottom edges of nonempty columns in preview points, repeated source rows (wraps) and transitions between consecutive nonblank source lines across columns or pages (possible stanza cuts). These counts are heuristics. A manual break or a blank source line interrupts the sequence.
- Advisory checks estimate how many original letters and digits remain by frequency, flagging less than 95% coverage. This ignores order and can miss substituted or repeated words. A gap above 20% of page height in one column or a final page with the last row starting in the top 35% also warrants visual inspection. These signals do not prove a layout defect. Check syllable alignment, uncommon symbols and stanza breaks by eye.

To inspect a local reference PDF:

```sh
CHORDLEAF_REFERENCE_PDF="/path/to/original.pdf" pnpm exec node tests/reference-pdf.mjs
```

Do not commit that document or its generated outputs.

## Dependencies and pnpm

Use `pnpm add`, `pnpm add -D` or `pnpm update`. Commit changes to `package.json` and `pnpm-lock.yaml` together; do not generate another package manager's lockfile.

The workspace pins `app-builder-lib@26.18.0`'s `@electron/get` dependency to 5.1.0, the version used by Electron 45.7.0. Its native Fetch downloader removes the legacy `got`/`cacheable-request`/`http-cache-semantics` chain affected by [GHSA-ch52-4w7c-c8xp](https://github.com/advisories/GHSA-ch52-4w7c-c8xp). This build dependency requires Node.js 22.12 or later; use the project's Node.js 24 environment. Custom download options follow Fetch's `RequestInit` API, and proxy builds use `ELECTRON_GET_USE_PROXY=1` with `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`, as described in the [downloader's migration notes](https://github.com/electron/get/releases/tag/v5.0.0). Review and remove the scoped override when electron-builder adopts this downloader upstream; verify desktop packaging when changing it.

The desktop build targets macOS arm64. The workspace omits the unused Squirrel.Windows peer and updates ASAR, minimatch and tar to patched releases. ASAR 4 supports the modern glob API. Review these overrides on each builder upgrade and test the packaged app. Revisit the installer peer before adding a Windows target.

The browser audio worker and Transformers share ONNX Runtime Web. Keep the workspace override aligned with the direct dependency so the JavaScript bindings match the WASM files.

`pnpm-workspace.yaml` allows esbuild's required install script and disables core-js's script. Review new dependencies before extending that list. The configuration follows [pnpm's `allowBuilds` model](https://github.com/pnpm/pnpm.io/blob/main/docs/migration.md).

CI installs the declared pnpm version with `--frozen-lockfile`, then runs formatting, unit tests, the build, a high-severity dependency audit and Chromium, Firefox and WebKit browser tests against the built Node server on Linux. PDF and Word libraries load on demand; Vite may report large export bundles.

## Repository contents

Commit code, tests with invented examples, documentation, demo screenshots, licensed fonts and the attributed chord catalog. Exclude `node_modules/`, `dist/`, reports, personal files and local configuration, as defined in `.gitignore`.

The previous application was removed from the current tree. Historical commits retain it; removing that history requires a separate explicit history rewrite.

## Static content pages

`build/metadata.js` emits ES/EN content pages into `dist/` during the build: pairs such as `/es/editor-de-acordes/` and `/en/chord-sheet-maker/`. Each page is a self-contained HTML document with canonical and reciprocal `hreflang` links, Open Graph and Twitter tags, `WebPage`/`FAQPage` JSON-LD, a real screenshot, a short FAQ, a repeated CTA and a footer with guide, privacy, import-policy, changelog and GitHub links. Pages only load the built CSS assets (`assets/index-*.css` and `content-pages.css`); they contain no executable scripts, so the CSP stays untouched.

The same build writes the sitemap covering the home pair plus every content pair with `lastmod` and locale alternates. `scripts/check-metadata.mjs` (run by `pnpm check`) validates titles, descriptions, canonicals, reciprocal hreflang, structured data, footers, escaping, 600+ words per page and every internal link. Update `build/content-dates.json` only when a page's substantive content changes; rebuilding alone must not advance sitemap dates. Keep the copy original: no third-party lyrics, no public song index, no invented promises, and keep the privacy and import-policy pages consistent with `SECURITY.md` and the web-import section above. `public/images/editor-workspace.png` is the current screenshot used by those pages; refresh it from `docs/images/workspace.png` when the interface changes.

## Releases

The application version is declared in `package.json` and `desktop/package.json`; published releases are listed on [GitHub](https://github.com/antoniomml/chordleaf/releases). For each release:

1. Update `version` in `package.json` and `desktop/package.json` and add its changes to `CHANGELOG.md`.
2. Run frozen installation, formatting, tests, build and browser checks.
3. Merge the checked pull request into `main`.
4. Create an annotated `vX.Y.Z` tag on the merged `main` commit, push it, then publish release notes on GitHub. Keep existing tags immutable.
5. Verify that production `/release.json` reports that version and the exact tagged commit. A matching version string alone does not identify a deployment.

`private: true` in `package.json` prevents accidental registry publication; it does not control GitHub repository visibility. The original application code is licensed under MIT; third-party notices must be retained.

## Web imports and production

`pnpm dev` and `pnpm preview` include `/api/import-web`. For a built application with the same endpoint, run `pnpm build` followed by `pnpm start` (Node.js, default `127.0.0.1:3000`; configure `HOST` and `PORT` as needed). Put a normal HTTPS reverse proxy in front for a public deployment. Hosting `dist/` alone does not enable web downloads.

For Vercel, follow [Deployment](deployment.md); the endpoint is disabled until explicitly enabled after firewall configuration. Local `dev`, `preview` and `start` enable it unless the process environment sets `CHORDLEAF_WEB_IMPORT_ENABLED=false`.

The endpoint accepts HTTPS song URLs from the allowlisted hosts only: Ultimate Guitar, LaCuerda, AcordesWeb, TusAcordes, Chordie and Acordes.cc, plus Cifra Club for saved-HTML compatibility. Redirects are checked against the same host allowlist, downloads time out after 18 seconds, and HTML is limited to 3 MiB. No accounts, cookies or credentials are forwarded. The browser extracts song text from inert HTML; downloaded scripts are never run. Sites can block downloads or change their markup; inaccessible versions produce an error and the file/text import remains available.

`CHORDLEAF_LIVE_IMPORTS=1 node tests/import-browser.mjs` additionally exercises public song URLs through the running server. Regular CI uses invented fixtures and does not depend on third-party availability.

## Production parity and optional audits

For the same compiled assets and headers used in production, build, run `PORT=5173 pnpm start`, and execute `pnpm test:e2e` in another terminal. Stop Vite first if it is using that port. Browser fixtures use the UI and mocked external pages, so they also work with a production build.

The browser suite runs axe-core in the empty workspace, new-song dialog, editor and chord workspace. It also verifies the accessible column state and delayed previews for long songs. Run manual keyboard, screen-reader and 200% zoom checks before release; automated checks are not a complete accessibility certification. Lighthouse can be run as a temporary tool on a protected Vercel preview. Local timings are not field performance measurements.

Environment variables are documented in [.env.example](../.env.example). Vite reads `SITE_URL` during builds. The Node import handler reads its process environment: export `CHORDLEAF_WEB_IMPORT_ENABLED=false` in your shell when testing disabled imports locally. Do not prefix secrets with `VITE_`; those variables are exposed to browser bundles.

For the cross-browser persistence/backup suite, install the engines with `pnpm exec playwright install chromium firefox webkit`, then run `pnpm test:compatibility` against the built server. `CHORDLEAF_BROWSERS=chromium,webkit` narrows local diagnosis; CI deliberately runs all three engines.

## PWA icons and offline support

The installable web app manifest is `public/manifest.webmanifest`. Its PNG icons are generated from `public/logo.svg` and committed to the repository:

```sh
pnpm pwa:icons
```

The command renders every size with the Playwright Chromium already installed for browser tests and rewrites `public/icons/*.png`. Run it after changing the logo and commit the result.

`build/pwa.js` generates `/sw.js` from `build/service-worker.js` after Vite and the metadata plugin have emitted their resources. Installation precaches the EN/ES entry routes, every built asset (including lazy import/export libraries and workers), fonts, icons and licenses. No online reload or first online export is required. `/api/*` and cross-origin requests are never cached.

The cache identifier hashes the worker template and resource contents automatically. An update waits for existing Chordleaf tabs to close, so old clients keep their own lazy libraries until they finish. Activation then removes previous Chordleaf caches. Navigation is network-first; hashed assets are cache-first; public fonts and icons revalidate in the background. A failed install leaves the previous worker available.

The build also emits `/release.json` with the package version and source commit (`VERCEL_GIT_COMMIT_SHA`, or the local Git HEAD). Compare it with the dereferenced release tag when checking production. A local build with uncommitted edits reports its base commit and is not a release artifact.

To exercise the manifest and the offline shell against a production build:

```sh
pnpm build
PORT=5173 pnpm start
# In another terminal:
CHORDLEAF_URL=http://localhost:5173 node tests/pwa-browser.mjs
```

`tests/pwa-browser.mjs` runs on Chromium, Firefox and WebKit; local runs skip WebKit when the host lacks its system libraries, and `CHORDLEAF_BROWSERS=chromium,firefox` narrows the engines. It checks the manifest, icon sizes, installation without a controlled online reload, offline editing, first-time PDF/Word exports and the `/api/*` exclusion. Chromium also clears the HTTP cache before going offline. The local HTML fallback suite verifies that saved markup cannot execute or initiate embedded-resource requests, even with CSP disabled for the test.

## Local website imports

The ordinary website cannot read another origin's page unless that origin grants CORS permission. `no-cors` returns an unreadable response, and forwarding a visitor IP header from Vercel does not change the outbound IP. Keep server-side downloads as an optional supported-provider flow; do not add public proxy services, identity spoofing or automatic retries after source blocks.

The website import dialog initially offers only the URL download. A structured `SOURCE_FORBIDDEN` error identifies an upstream 403; only that error reveals a collapsed saved-HTML fallback and the upcoming-extension notice. Other failures do not reveal it. Editing the URL, retrying or reopening the dialog resets the fallback. Text pasting remains in the existing text/file import screen. `src/local-web-import.js` validates local file size and source metadata, and `src/ui/local-web-import.js` handles file selection. `src/web-markup.js` uses DOMPurify with an explicit tag/attribute allowlist to return an inert fragment, preserving provider metadata and preformatted text. Scripts, images and frames are removed, and the fragment is never inserted into the live document. Keep sanitization in this shared path for both server and local imports. Tests use invented songs; do not commit downloaded third-party pages.

## Import, export and entry controllers

`src/app.js` coordinates workspace state and navigation. Recent lists and explicit deletion live in `src/ui/recent-projects.js`; delegated sheet events live in `src/ui/preview-interactions.js`. Workspace backup parts are prepared before any download is offered. `src/ui/song-import.js` owns import dialogs, cancellation, validation and prepared-song callbacks; `src/ui/song-export.js` snapshots songs for exports and manages editable-project downloads. `src/ui/entry.js` and `build/entry.js` share the startup sheet and initial HTML geometry to keep the layout stable while the editor loads.

## Reproducible laboratory measurements

```sh
node scripts/audit-web.mjs https://chordleaf.com/es/
# Or the running built server:
node scripts/audit-web.mjs http://localhost:5173/es/
```

The script measures three fresh Chromium contexts per viewport with service workers blocked. Mobile uses 150 ms latency, 1.6 Mbps download, 750 Kbps upload and fourfold CPU throttling. Programmatic text updates dispatch the actual editor input handler, then wait for persisted content; these measurements do not represent typing speed or field INP. Download timings include generation, lazy-library loading and saving the invented output file. Run without competing browser suites for less CPU contention. Ignored outputs go to `artifacts/audit/`.

The [2026-10-01 audit](audit-2026-10-01.es.md) distinguishes the live deployed version from local fixes and records unverified native Mac and Vercel-account checks. [Reviewed wiki source](wiki/README.md) is versioned here; the public GitHub wiki is a separate repository and requires a separate publication.

## Python dependency maintenance

Dependabot tracks `experiments/audio` weekly. CI audits the pinned desktop, neural and browser-conversion requirements without installing their heavy model runtimes. The complete desktop/neural lockfiles include SHA-256 hashes for their PyPI distributions; their setup commands enforce `--require-hashes`. After reviewed version changes, run `python3 scripts/hash-python-locks.py` to refresh hashes without changing versions, then verify installation on the intended platform. The optional direct-dependency manifests remain separate research variants.

SymPy 1.14 requires mpmath below 1.4 in both lockfiles. Check the dependency constraints before updating that pin.
