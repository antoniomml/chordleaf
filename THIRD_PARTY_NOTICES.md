# Third-party notices

## Guitar positions

`src/data/guitar.json` and `src/data/barres.json` derive from [`tombatossals/chords-db`](https://github.com/tombatossals/chords-db), file `lib/guitar.json`, downloaded September 20, 2026. Copyright © 2016 David Rubert. Its MIT license is reproduced in full in [`src/data/LICENSE.chords-db`](src/data/LICENSE.chords-db).

The transformation retains the frets of all positions, converting them to absolute fret numbers and normalizing roots and basses by pitch class. Barre annotations are retained by absolute fret pattern in `src/data/barres.json`; finger numbers are not included. The update script is `scripts/import-chords.mjs`. Positions are processed locally; normal use does not query a service.

The web distribution also includes the catalog license at `public/licenses/chords-db.txt`, linked from the chord browser.

## Document font

Google Sans Code uses the SIL Open Font License included in [`public/fonts/OFL-GoogleSansCode.txt`](public/fonts/OFL-GoogleSansCode.txt).

## Interface font

DM Sans is self-hosted as variable WOFF2 files from the official Google Fonts CSS service, retrieved September 21, 2026. Copyright 2014 The DM Sans Project Authors. The SIL Open Font License is included in [`public/fonts/OFL-DMSans.txt`](public/fonts/OFL-DMSans.txt). Latin and Latin Extended subsets preserve the existing interface typography without external requests.

Source: [Google Fonts DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans). Fonts are distributed unchanged under their own license.

## Local PDF recognition

[Tesseract.js](https://github.com/naptha/tesseract.js), its [WebAssembly core](https://github.com/naptha/tesseract.js-core) and the Spanish and English Tesseract models are distributed under [Apache 2.0](public/licenses/ocr.txt). The MIT-licensed `@tesseract.js-data` packages supply the model files.

## Dependencies

Exact versions appear in `pnpm-lock.yaml`. Each package retains its own license. This document does not replace those licenses. Chordleaf's original application code is licensed under the MIT license in LICENSE.

## Optional local audio experiment

The optional Python environment uses [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and [lv-chordia](https://github.com/openmirlab/lv-chordia), a package of the pretrained models from Junyan Jiang, Ke Chen, Wei Li and Gus Xia, _Large-Vocabulary Chord Transcription via Chord Structure Decomposition_, ISMIR 2019 ([original repository](https://github.com/music-x-lab/ISMIR2019-Large-Vocabulary-Chord-Recognition)). These projects identify their code as MIT licensed; their installed distributions retain their own notices. The local lv-chordia installation includes the research checkpoints. Exact tested dependencies are listed in `experiments/audio/requirements-neural.lock.txt`.

The repository and web distribution include converted LV-Chordia ONNX networks under `public/models/lv-chordia-web-v1/`. The browser downloads them only when the user requests audio setup. Their provenance and full MIT notices, including the conversion, appear in [`public/licenses/browser-audio.txt`](public/licenses/browser-audio.txt); retain this file with the distributed models. Optional browser Whisper and Qwen lyric weights are downloaded separately from pinned model revisions and are not included in this repository. Their license and source notices are also recorded in that file.

User PDFs, recordings and official preview audio used for the local pilot are not part of the software distribution and retain their respective rights.

## Optional lyric models and research data

Apple Silicon lyric inference optionally uses [MLX Audio](https://github.com/Blaizzy/mlx-audio) and the [Qwen3-ASR / ForcedAligner family](https://github.com/QwenLM/Qwen3-ASR/), downloaded separately from the MLX Community repositories. Pinned revisions appear in `experiments/audio/qwen_worker.py`; installed projects and downloaded models retain their own licenses and notices. Lyric weights are not embedded in the web application. NVIDIA Parakeet v3 and its MLX port were evaluated locally but are not an application dependency.

The chord-training research uses [GuitarSet 1.1.0](https://zenodo.org/records/3371780), by Qingyang Xi, Rachel M. Bittner, Johan Pauwels, Xuzhou Ye and Juan Pablo Bello, under CC BY 4.0. Please cite _GuitarSet: A Dataset for Guitar Transcription_, ISMIR 2018. The chord type and note classifiers in `src/browser-audio/quality.json` and `src/browser-audio/notes.json` contain coefficients fitted to relative pitch features from these accompaniments. Original dataset files, individual feature vectors and intermediate checkpoints stay outside Git.

The local network in `src/browser-audio/billboard.json` uses Chordino features and reference annotations from the [McGill Billboard Project](https://ddmal.ca/research/The_McGill_Billboard_Project_%28Chord_Analysis_Dataset%29/) ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). John Ashley Burgoyne, Jonathan Wild and Ichiro Fujinaga, _An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis_, ISMIR 2011, pp. 633–638. The five classifiers in `band-types.json` were fitted to GuitarSet (CC BY 4.0, credited above) using this network's predictions and internal activations as additional inputs. No Billboard audio, annotations or per-song features are included.

Chordleaf Wave v1 (`src/browser-audio/wave.json`) combines a network trained on original synthetic audio with transition statistics from the CC0 McGill Billboard annotations credited above. Evaluation uses [AAM, Artificial Audio Multitracks Dataset](https://zenodo.org/records/5794629) by Fabian Ostermann and Igor Vatolkin ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The first 50 mixes were downmixed and resampled locally for evaluation. No AAM material is distributed or used to fit weights.

The coefficients in `src/browser-audio/partials.json` are fitted to spectral features and performed chord annotations from GuitarSet (CC BY 4.0, credited above). [Vocadito](https://zenodo.org/records/5578807) is used only to test robustness against unrelated singing mixed locally into the accompaniments. No recordings are distributed.

Browser source separation uses optional downloads of Spleeter or [HTDemucs](https://huggingface.co/VannethYann/htdemucs-onnx). See [audio notices](public/licenses/browser-audio.txt) for exact sources and licensing details. The offline comparison additionally uses Vocadito for evaluation mixtures, the Spotify Basic Pitch wheel (Apache 2.0) and a separately compiled Chordino host (GPL 2 or later when linked with Chordino). The recordings, wheel, Chordino sources and compiled host are excluded from the application.

The lyric benchmark uses [Jam-ALT](https://huggingface.co/datasets/jamendolyrics/jam-alt). Each recording keeps its own license, recorded by the download script; recordings and reference lyrics are not redistributed with this software or used here for training. This notice does not grant rights beyond those of the original datasets and models.

## Desktop candidate

The desktop distribution includes Electron (with its Chromium/Node third-party notices), a relocatable CPython distribution from [python-build-standalone](https://github.com/astral-sh/python-build-standalone), and the Python packages pinned in `experiments/audio/requirements-desktop.lock.txt`. Their installed license files and dist-info notices remain in the runtime. `artifacts/desktop/runtime/provenance.json` records the runtime archive URL and SHA-256 used for a build.

The desktop runtime includes the five original LV-Chordia research checkpoints distributed by its package, together with that package's MIT notice. The web distribution uses the converted networks described above. Qwen and Whisper weights are downloaded separately on the user's explicit request. The desktop installer never contains the user's recordings, lyric references, GuitarSet recordings or intermediate research checkpoints.
