# Architecture

chordleaf is a browser application built with ES modules and Vite. Editing and file import/export work without a backend. Importing a public website uses a small Node.js endpoint, shared by the local server and the Vercel function. Open and closed songs live in memory and are saved atomically to `localStorage` under `chordleaf-v1`; legacy `chordi-v1` and separate Recent data are migrated on the next save. Closed songs have no automatic eviction. Exports provide portable backups, including closed songs.

## Modules

| File                                 | Responsibility                                                                                |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `src/app.js`                         | Song state, document/key sections and control wiring.                                         |
| `src/ui/pages.js`                    | Escaped HTML for the document preview.                                                        |
| `src/ui/intro-copy.js`               | Shared English/Spanish introduction for the app and static entry pages.                       |
| `src/chords-panel.js`                | Chord sidebar, catalog search, interactive fretboard and replacement workflow.                |
| `src/harmony.js`                     | Guitar pitches, formula matching, theoretical note spelling and token replacement.            |
| `src/dictionary-ui.js`               | Song chord cards, custom shape editor and draggable sheet diagrams.                           |
| `src/dictionary.js`                  | Shared diagram geometry and rendering for preview and exports.                                |
| `src/editor-tools.js`                | Expanded editor and accessible workspace divider.                                             |
| `src/music.js`                       | Symbols, transposition, line parsing, estimated keys and diagrams.                            |
| `src/data/guitar.json`               | Local catalog of guitar positions using absolute frets.                                       |
| `src/layout.js`                      | Shared model for lines, collisions, columns and pages.                                        |
| `src/files.js`                       | Import/export with on-demand dependencies.                                                    |
| `src/ui/song-import.js`              | Import dialogs, cancellation, validation and prepared-song callbacks.                         |
| `src/ui/song-export.js`              | Snapshot exports, print controls and editable-project downloads.                              |
| `src/ui/inline-edits.js`             | Capture focused sheet drafts without replacing the input; commit or cancel them consistently. |
| `src/ui/sheet-chords.js`             | Chord-only cursor, inline insertion, row selection and clipboard interactions on the sheet.   |
| `src/ui/sheet-draft.js`              | Native text caret mapping and immediate chord positioning while lyrics are edited.            |
| `src/chord-editing.js`               | Validated chord fragments and atomic source transformations, independent of visual padding.   |
| `src/document-history.js`            | Shared, bounded document undo/redo per song, invalidated by unrelated source changes.         |
| `src/ui/entry.js` / `build/entry.js` | Shared sheet and static entry layout before editor initialization.                            |
| `src/pdf-import.js`                  | Geometric interpretation of extracted PDF text.                                               |
| `src/fonts.js`                       | Document font loading and embedding.                                                          |

Sections hide the entire inactive sidebar content without destroying the text editor. The expanded editor moves the existing textarea, retaining selection and undo history. The native dialog manages focus, an inert background and Escape.

## Musical positions

`parseSong` produces lyrics and `{ at, chord }` marks. `at` is the index into lyrics without chord tokens. `layout` adds `x` (the chord label's left edge in monospaced characters) and `lane` (vertical collision avoidance). Labels use `floor((length - 1) / 2)` as their reference-character offset: the middle character for odd lengths, the left middle for even lengths. `spaceChordAnchors` pads only the display to keep centred labels inside margins and avoid collisions. Rows also retain a display-to-source `positions` map for direct sheet dragging, including wrapping and collision padding. PDF and Word share the same label geometry. The sheet controller updates only the selected original bracket token and invalidates undo when another edit changes the source.

Editor positions use UTF-16 indices, matching textarea APIs. Western lyrics and chord symbols are the primary target; emoji and combining characters do not have guaranteed monospaced alignment. For external PDFs, pages without selectable text use Tesseract.js in a dedicated local worker. The Spanish and English models and WebAssembly core ship with the offline shell. Only the recognition code runs on demand. Pages are rendered sequentially at up to 2600 pixels on the longest side. The OCR stage has a 150-second limit per document and shares the normal text and fragment budgets. Word geometry feeds the same chord and lyric parser as selectable PDFs.

## Catalog and custom shapes

JSON keys use `pitchClass:suffix`, with pitch classes 0–11 (C–B). Slash bass notes become pitch classes. Positions contain six frets, low to high: `-1` muted, `0` open, positive absolute frets. The application preserves the chords-db positions rather than inventing approximate fingerings. `scripts/import-chords.mjs` transforms the upstream JSON; attribution is in `THIRD_PARTY_NOTICES.md`.

Diagram frames store independent `width`, `height` and `columns`. Shared geometry derives rows and a proportional cell size, so changing frame dimensions does not trigger unexpected column changes. Legacy frames derive their original column count once when opened; TXT preserves the explicit frame settings, and PDF/Word reuse the same geometry.

Custom shapes are keyed by the song's chord symbol. They travel with TXT metadata and feed the diagrams in preview and exports. A chord selection can replace one matching bracket token or all of them; replacing all also updates explicit diagram references. The immediate undo snapshot restores text, shapes and stickers and is invalidated by later text edits.

## Harmonic identification

The identifier is independent of the fingering catalog. It calculates MIDI pitches from standard tuning and selected frets, deduplicates pitch classes, finds the actual lowest pitch and compares every chromatic root against explicit formulas. It never discards extra sounding notes to force a match. See [the model, supported vocabulary and limits](https://github.com/antoniomml/chordleaf/wiki/Harmony-model).

## Verification and evolution

Unit tests cover import, anchors, harmony, specific voicings and pagination. Browser tests exercise editing, section isolation, dialogs, chord replacement, responsive layouts, the A4 print stylesheet and the TXT, ChordPro, PDF and Word exports. `artifacts/` and `output/` are ignored local outputs.

Keep model transformations separate from UI controls. Audio transcription is an optional experiment with separate browser/native runtimes, explicit model downloads and manual review. It must not become a prerequisite for editing or printing chord sheets.

## Language and untrusted data

`src/i18n.js` and `src/locales/en.js` translate UI literals into English; Spanish is the source locale. The browser language chooses the initial interface and the explicit EN / ES selection is saved separately under `chordleaf-language`; the previous `chordi-language` key remains readable for migration. Switching saves the workspace and reloads; if storage fails, it keeps the current language and document. In tagged templates, only literal segments are translated. Interpolated titles, lyrics and chord symbols are preserved and HTML callers still escape user content. Add new copy to the English catalog and use `t` for labels, status messages and templates.

`src/song-state.js` rebuilds known data fields when restoring storage or reading TXT metadata. It validates fret shapes, numeric settings and safe IDs. Its text budget is shared by direct edits, chord insertion/replacement, alignment and transposition. New imports are bounded to 10 MiB per file, 50 PDF pages and 50,000 text characters; existing song text is not truncated on browser restore. Project and workspace exports validate the same import budgets before download. Malformed workspace JSON is not overwritten and can be downloaded for recovery.

`api/import-web.js` awaits `server/web-import.js`. The same handler supplies development, production preview and the standalone server. Vercel serves `dist/` through its CDN; it does not run `pnpm start`. `vercel.json` and `server/security.js` share security headers. The CSP allows inline styles for generated sheet geometry, but no inline scripts, remote scripts or remote connections from the browser.

Web extraction is provider-specific, not song-specific. `src/web-import.js` reads the structured Ultimate Guitar payload, LaCuerda's real `#t_body` sheet container, AcordesWeb's `#chordsPre`, TusAcordes' `.tablatura-content` (Spanish chord names), Chordie's `#song` text lines and Acordes.cc's preformatted sheet. Cifra Club containers are still parsed for saved HTML, although its server downloads are blocked. LaCuerda `/TXT/` responses are accepted as `text/plain` only on allowlisted LaCuerda hosts; their metadata header is separated from the chord sheet before normal text import. Downloaded markup remains inert and is never mounted.

## Production readiness modules

- `src/ui/shell.html`: static, bilingual application shell; user values never enter this template.
- `src/ui/language.js`: accessible language menu, persistence and route switching.
- `src/i18n.js` and `src/locales/en.js`: source-literal translations; interpolated song text is not translated. `/en/` and `/es/` select the interface language.
- `src/workspace-session.js`: exclusive Web Lock acquired before loading storage. Handoffs release only after successful persistence; a failed save or unresponsive messaging channel retains the current owner and lets the requester retry. The owner saves and releases on page exit; restored back/forward pages reload before editing.
- `src/workspace-backup.js`: versioned JSON backup and additive restore, with fresh song identifiers and known-field sanitization.
- `src/fit-song.js` and `src/fit-worker.js`: bounded auto-fit in a dedicated worker. It prefers a one-page layout that keeps every source line intact (one column on ties); when one page is impossible it picks the two-column layout with the fewest pages, then the fewest broken lines. Each search parses the song once; editing during a pending fit prevents stale results from being applied.
- `src/docx-limits.js`: ZIP central-directory preflight limits declared expanded content to 32 MiB and 2,000 entries. It rejects encrypted and unsupported archives; it is not a complete malicious-parser sandbox.
- `build/metadata.js`: static English/Spanish entry pages, canonical URLs, language links, social metadata and sitemap. English has one indexed canonical at `/`; `/en/` remains a direct language route and points to `/` as canonical.

The `src/ui/settings.js` render helpers and shared `src/ui/html.js` escaping utility keep presentation separate from application event/state wiring. `src/docx-import.js` owns the Word worker lifecycle; `src/docx-worker.js` validates and converts the archive without decoding images. `src/import-limits.js` applies cumulative PDF text/geometry budgets before canvas measurements. The import dialog aborts its current operation when closing or navigating back.
