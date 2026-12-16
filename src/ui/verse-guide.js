import { t } from "../i18n.js";
import { icon } from "./icons.js";

// This is a magnified view of source graphemes, outside the printable sheet.
// Display padding between crowded chords must never become a destination.
export function setupVerseGuide(tools, { move, step, navigate }) {
  const panel = document.createElement("div");
  panel.className = "verse-guide";
  panel.hidden = true;
  panel.innerHTML = t`<div class="verse-guide-header">
    <strong>Elige la letra de destino</strong>
    <button type="button" aria-label="Acorde anterior" title="Acorde anterior">${icon("previous")}</button>
    <span></span>
    <button type="button" aria-label="Acorde siguiente" title="Acorde siguiente">${icon("next")}</button>
  </div><div class="verse-letters" role="group" aria-label="Posición del acorde"></div>`;
  tools.prepend(panel);
  const [prev, next] = panel.querySelectorAll("button");
  const count = panel.querySelector("span");
  const strip = panel.querySelector(".verse-letters");
  prev.onclick = () => navigate(-1);
  next.onclick = () => navigate(1);
  strip.onclick = (event) => {
    const button = event.target.closest("[data-at]");
    if (button) move(Number(button.dataset.at));
  };
  strip.onkeydown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    step(event.key === "ArrowLeft" ? -1 : 1);
  };
  strip.addEventListener(
    "wheel",
    (event) => {
      if (event.deltaX || event.ctrlKey || !event.deltaY) return;
      const before = strip.scrollLeft;
      strip.scrollLeft += event.deltaY;
      if (strip.scrollLeft !== before) event.preventDefault();
    },
    { passive: false },
  );

  let previous, active, selected;
  function show(line, at) {
    const focused = strip.contains(document.activeElement);
    const index =
      at >= line.lyric.length
        ? line.boundaries.length - 1
        : line.boundaries.findIndex((value) => value >= at);
    at = line.boundaries[index];
    if (previous === line && active?.dataset.at === String(at)) return;
    const existing =
      previous === line && strip.querySelector(`[data-at="${at}"]`);
    if (existing && line.boundaries.length <= 61) {
      active.removeAttribute("aria-pressed");
      active.tabIndex = -1;
      existing.tabIndex = 0;
      existing.setAttribute("aria-pressed", "true");
      active = existing;
      center(active, focused);
      return;
    }
    // Keep the DOM bounded even for a pasted verse thousands of letters long.
    const start = Math.max(0, index - 60);
    const cells = document.createDocumentFragment();
    let current;
    for (let i = start; i < Math.min(line.boundaries.length, index + 61); i++) {
      const offset = line.boundaries[i];
      const value = line.lyric.slice(offset, line.boundaries[i + 1]);
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.at = offset;
      button.tabIndex = -1;
      const label = !value
        ? t("Fin del verso")
        : value === "\n"
          ? t("Salto de línea")
          : value.trim() || t("Espacio");
      button.textContent = !value
        ? "↵"
        : value === "\n"
          ? "↳"
          : value.trim() || "·";
      button.setAttribute("aria-label", label + " · " + (i + 1));
      if (offset === at) {
        current = button;
        button.tabIndex = 0;
        button.setAttribute("aria-pressed", "true");
      }
      cells.append(button);
    }
    strip.replaceChildren(cells);
    previous = line;
    active = current;
    center(current, focused);
  }
  function center(current, focused) {
    strip.scrollLeft =
      current.offsetLeft + (current.offsetWidth - strip.clientWidth) / 2;
    if (focused) current.focus({ preventScroll: true });
  }
  function position(chord) {
    const box = tools.parentElement.getBoundingClientRect();
    const row = chord.row.el.getBoundingClientRect();
    const side = box.height < 410 && box.width >= 680;
    tools.classList.toggle("guide-side", side);
    tools.classList.toggle(
      "guide-left",
      side && chord.el.getBoundingClientRect().left > box.left + box.width / 2,
    );
    tools.classList.toggle(
      "guide-top",
      !side &&
        row.bottom > box.bottom - 240 &&
        row.top > box.top + box.height / 2,
    );
  }
  new ResizeObserver(() => {
    requestAnimationFrame(() => {
      if (!selected || !active || tools.hidden) return;
      position(selected);
      center(active, false);
    });
  }).observe(tools.parentElement);
  return {
    show,
    refresh(chord, line, at, index, total) {
      selected = chord;
      panel.hidden = !chord;
      tools.classList.toggle("with-guide", Boolean(chord));
      if (!chord) {
        previous = active = undefined;
        strip.replaceChildren();
        tools.classList.remove("guide-top", "guide-side", "guide-left");
        return;
      }
      prev.disabled = index === 0;
      next.disabled = index === total - 1;
      count.textContent = t`Acorde ${index + 1} / ${total}`;
      position(chord);
      show(line, at);
    },
  };
}
