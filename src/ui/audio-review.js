import { t } from "../i18n.js";
import { formatAudioTime } from "../audio-import.js";
import {
  audioReview,
  correctAudioChord,
  reviewChoices,
  reviewSameBass,
  reviewVariants,
  saveReview,
} from "../audio-review.js";

export function markUncertainChords(song, pages) {
  const state = audioReview(song);
  const button = document.getElementById("audio-review-open");
  button.hidden = !state;
  if (!state) return 0;
  const marks = new Map(
    state.entries.map((e, i) => [e.line + "-" + e.offset, i]),
  );
  const pending = state.entries.filter((e) => e.review).length;
  button.textContent =
    "♫  " + t("Revisar acordes") + (pending ? " · " + pending : "");
  for (const el of pages.querySelectorAll(".sheet-chord[data-align-start]")) {
    const index = marks.get(
      el.closest(".song-line").dataset.line + "-" + el.dataset.alignStart,
    );
    if (index === undefined) continue;
    el.dataset.recording = index;
    const uncertain = state.entries[index].review;
    el.classList.toggle("audio-uncertain", uncertain);
    el.title = uncertain
      ? t("Acorde dudoso. Pulsa para revisarlo.")
      : t("Escuchar y revisar");
    el.setAttribute("aria-label", el.dataset.chord + " · " + el.title);
  }
  return pending;
}

// Create one object URL for the lifetime of the dialog, even when looping.
function player(file, el) {
  const original = new Audio();
  let audio = original,
    filtered,
    context;
  let timer,
    active = false,
    run = 0;
  const play = el("play"),
    bass = el("bass"),
    loop = el("loop"),
    error = el("play-error");
  function stop() {
    run++;
    active = false;
    clearTimeout(timer);
    audio.pause();
    play.textContent = "▶ " + t("Escuchar");
  }
  function fail() {
    stop();
    if (audio !== original) {
      audio = original;
      bass.checked = false;
      bass.disabled = true;
      error.textContent = t(
        "Filtro no disponible. Puedes escuchar el original.",
      );
      return;
    }
    error.textContent = t(
      "No se puede reproducir este archivo. Puedes seguir corrigiendo los acordes.",
    );
    play.disabled = true;
    bass.disabled = true;
  }
  let url;
  play.disabled = false;
  bass.checked = false;
  bass.disabled = !window.AudioContext;
  loop.checked = false;
  error.textContent = "";
  try {
    url = URL.createObjectURL(file);
    original.onerror = () => {
      if (audio === original) fail();
    };
    audio.preload = "metadata";
    audio.src = url;
  } catch {
    fail();
  }
  // Route only a second, on-demand player through Web Audio. An unsupported
  // filter or a suspended context must not break ordinary playback.
  function focusBass() {
    if (!filtered) {
      filtered = new Audio();
      audio = filtered;
      context = new AudioContext();
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 180;
      filter.Q.value = -3;
      context
        .createMediaElementSource(filtered)
        .connect(filter)
        .connect(context.destination);
      filtered.src = url;
    }
    audio = filtered;
    return context.resume();
  }
  function select({ start, end }) {
    stop();
    el("time").textContent =
      formatAudioTime(start) + " – " + formatAudioTime(end);
    function listen() {
      const token = ++run;
      active = true;
      play.textContent = "■ " + t("Detener");
      function boundary() {
        if (token !== run) return;
        const remaining = end - audio.currentTime;
        if (remaining <= 0.008 || audio.ended) {
          stop();
          if (loop.checked) listen();
        } else
          timer = setTimeout(
            boundary,
            Math.max(10, Math.min(200, remaining * 1000)),
          );
      }
      try {
        audio = original;
        const ready = bass.checked ? focusBass() : undefined;
        audio.currentTime = start;
        Promise.all([ready, audio.play()])
          .then(boundary)
          .catch(() => {
            if (token === run) fail();
          });
      } catch {
        fail();
      }
    }
    play.onclick = () => (active ? stop() : listen());
    bass.onchange = () => {
      if (!active) return;
      stop();
      listen();
    };
  }
  return {
    select,
    dispose() {
      stop();
      play.onclick = null;
      bass.onchange = null;
      original.onerror = null;
      for (const media of [original, filtered]) {
        if (!media) continue;
        media.removeAttribute("src");
        media.load();
      }
      context?.close().catch(() => {});
      if (url) URL.revokeObjectURL(url);
    },
  };
}

export function setupAudioReview({
  song,
  apply,
  history,
  render,
  align,
  finish,
  editing,
}) {
  const el = (id) => document.getElementById("review-" + id);
  const dialog = document.getElementById("audio-review");
  const pages = document.getElementById("pages");
  let session;
  function close() {
    session?.audio.dispose();
    session = undefined;
  }
  dialog.addEventListener("close", () => {
    if (!dialog.open) close();
  });
  el("close").onclick = () => dialog.close();
  window.addEventListener("pagehide", () => {
    if (dialog.open) dialog.close();
    close();
  });
  const input = el("input"),
    all = el("all");
  function entry() {
    return session.state.entries[session.index];
  }
  function action() {
    el("error").textContent = "";
    el("apply").textContent =
      input.value.trim() === entry().label ? t("Confirmar") : t("Aplicar");
  }
  function show(index, message = "") {
    const { state, audio, undos } = session;
    const { entries, text } = state;
    session.index = index;
    const current = entry();
    audio.select(current);
    const pending = entries.filter((e) => e.review).length;
    el("label").textContent = current.label;
    el("position").textContent =
      index +
      1 +
      " / " +
      entries.length +
      (current.review ? " · " + t("Acorde dudoso") : "");
    const raw = text.split("\n")[current.line];
    const mark = document.createElement("mark");
    mark.textContent = current.label;
    const end = current.offset + current.label.length + 2;
    el("line").replaceChildren(
      (current.offset > 30 ? "…" : "") +
        raw.slice(Math.max(0, current.offset - 30), current.offset),
      mark,
      raw.slice(end, end + 30) + (raw.length > end + 30 ? "…" : ""),
    );
    input.value = current.label;
    function option(label) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.onclick = () => {
        input.value = label;
        action();
      };
      return button;
    }
    const choices = reviewChoices(current, entries);
    el("options").replaceChildren(...choices.map(option));
    const variants = reviewVariants(current.label, choices);
    const same = reviewSameBass(current.label, [...choices, ...variants]);
    el("more").open = false;
    el("more").hidden = !variants.length && !same.length;
    el("variants").replaceChildren(...variants.map(option));
    el("keep").hidden = !same.length;
    el("same").replaceChildren(
      ...same.map((label) => {
        const button = option(label);
        button.addEventListener("click", () => {
          all.checked = false;
        });
        return button;
      }),
    );
    const count = entries.filter((e) => e.label === current.label).length;
    all.checked = false;
    el("repeat").hidden = count < 2;
    el("repeat").querySelector("span").textContent =
      t("Aplicar a todas las apariciones de") +
      " " +
      current.label +
      " (" +
      count +
      ")";
    el("prev").disabled = el("next").disabled = entries.length < 2;
    el("pending").disabled = current.review && pending === 1;
    el("pending").textContent = el("pending").disabled
      ? t("Última duda")
      : pending
        ? t("Siguiente duda") + " · " + pending
        : t("Listo");
    el("undo").disabled = !undos.length;
    el("message").textContent = message;
    action();
  }
  function open(index) {
    if (dialog.open || !finish()) return;
    const target = song(),
      state = audioReview(target);
    if (!state) return;
    close();
    session = {
      target,
      state,
      audio: player(state.file, el),
      undos: state.undos,
    };
    const first = state.entries.findIndex((e) => e.review);
    show(
      index !== undefined && state.entries[index] ? index : Math.max(0, first),
    );
    dialog.showModal();
    el("play").focus({ preventScroll: true });
  }
  function move(step) {
    const n = session.state.entries.length;
    show((session.index + n + step) % n);
  }
  function pending(message) {
    const { state, index } = session;
    const next = state.entries.findIndex((e, i) => i > index && e.review);
    const at = next < 0 ? state.entries.findIndex((e) => e.review) : next;
    if (at < 0 && !message) dialog.close();
    else show(at < 0 ? index : at, message);
  }
  el("prev").onclick = () => move(-1);
  el("next").onclick = () => move(1);
  el("pending").onclick = () => pending();
  input.oninput = action;
  input.onfocus = () => input.select();
  el("form").onsubmit = (event) => {
    event.preventDefault();
    const { target, state, index, undos } = session;
    if (target !== song() || state.text !== target.text) return dialog.close();
    let result;
    try {
      result = correctAudioChord(state, index, input.value, all.checked);
    } catch (error) {
      el("error").textContent = error.message;
      return;
    }
    if (!result) {
      el("error").textContent = t(
        "Introduce un acorde válido, por ejemplo C o Em7.",
      );
      input.focus();
      return;
    }
    const old = {
      text: state.text,
      entries: state.entries,
      index,
      after: result.text,
    };
    saveReview(result.text, state, result.entries);
    if (result.text !== old.text) apply(result.text);
    else render();
    undos.push(old);
    if (undos.length > 50) undos.shift();
    input.blur();
    pending(t("Acordes revisados") + " · " + result.count);
    el("play").focus({ preventScroll: true });
  };
  el("undo").onclick = () => {
    const { state, undos, target } = session;
    const old = undos.at(-1);
    if (!old || target !== song() || target.text !== old.after) return;
    if (old.text !== old.after && history.peek()?.before !== old.text) return;
    saveReview(old.text, state, old.entries);
    if (old.text !== old.after) history.restore();
    else render();
    undos.pop();
    show(old.index, t("Cambio deshecho"));
  };
  el("align").onclick = () => {
    const index = session.index;
    dialog.close();
    align();
    const chord = pages.querySelector('[data-recording="' + index + '"]');
    chord?.scrollIntoView({ block: "center", inline: "nearest" });
    chord?.focus({ preventScroll: true });
    chord?.click();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && dialog.open) dialog.close();
  });
  document.getElementById("audio-review-open").onclick = () => open();
  function select(event) {
    const chord = event.target.closest("[data-recording]");
    if (!chord || editing()) return;
    event.preventDefault();
    open(Number(chord.dataset.recording));
  }
  pages.addEventListener("click", select);
  pages.addEventListener("keydown", (event) => {
    if (["Enter", " "].includes(event.key)) select(event);
  });
  return open;
}
