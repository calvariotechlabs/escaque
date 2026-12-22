// Panel «Capturas» en el DOM: pinta `capturesMarkup`.
import type { Color } from "../core/index.js";
import { captureSummary, capturesMarkup } from "./captures.js";
import type { PlayedMove } from "./notation.js";

export interface CapturesView {
  /** Pinta las capturas de estas jugadas; `bottom` es el bando que está abajo en el tablero. */
  render(moves: readonly PlayedMove[], bottom: Color): void;
}

/** Texto fijo y marcado propio (nunca datos del usuario): se puede escribir con `innerHTML`. */
export function createCapturesView(content: HTMLElement): CapturesView {
  let last = "";
  return {
    render(moves, bottom) {
      const html = capturesMarkup(captureSummary(moves), bottom);
      if (html === last) return; // el texto del lector de pantalla no se vuelve a escribir si no cambia
      last = html;
      content.innerHTML = html;
    },
  };
}
