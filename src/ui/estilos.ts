// Los nueve estilos visuales de Escaque (issue #109). La elección se guarda en el dispositivo
// (localStorage) y solo cambia los colores de `tokens.css`; sin DOM. Sin elección manda el
// dispositivo: Azul, u Ónix si está en modo oscuro (lo resuelve la hoja de estilos).
// Lo leído del almacenamiento no es de confianza: solo se aceptan los nombres conocidos.
import type { KeyValueStore } from "./save.js";

export const STYLES = ["azul", "granate", "contraste", "onix", "esmeralda", "medianoche", "cobre", "marmol", "titanio"] as const;
export type Style = (typeof STYLES)[number];

export const STYLE_NAME: Readonly<Record<Style, string>> = {
  azul: "Azul",
  granate: "Granate",
  contraste: "Contraste",
  onix: "Ónix",
  esmeralda: "Esmeralda",
  medianoche: "Medianoche",
  cobre: "Cobre",
  marmol: "Mármol",
  titanio: "Titanio",
};

/** Color de la barra del navegador: el fondo (`--fondo-1`) de cada estilo. */
export const THEME_COLOR: Readonly<Record<Style, string>> = {
  azul: "#e9eeff",
  granate: "#ffe3eb",
  contraste: "#f4f4f4",
  onix: "#111113",
  esmeralda: "#05231b",
  medianoche: "#0a0e24",
  cobre: "#0b1c21",
  marmol: "#f3f3f0",
  titanio: "#dfe2e5",
};

/** La misma clave que lee `estilo-inicial.ts`, que se aplica antes de pintar. */
export const STYLE_KEY = "escaque:estilo";

export function isStyle(value: unknown): value is Style {
  return typeof value === "string" && (STYLES as readonly string[]).includes(value);
}

/** El estilo elegido, o `null` si no hay nada guardado, no es válido o el almacenamiento falla. */
export function loadStyle(store: KeyValueStore | null): Style | null {
  if (store === null) return null;
  try {
    const raw = store.getItem(STYLE_KEY);
    if (isStyle(raw)) return raw;
    if (raw !== null) store.removeItem(STYLE_KEY);
  } catch {
    // Almacenamiento bloqueado (modo privado, datos desactivados): decide el dispositivo.
  }
  return null;
}

export function saveStyle(store: KeyValueStore | null, style: Style): void {
  if (store === null) return;
  try {
    store.setItem(STYLE_KEY, style);
  } catch {
    // Sin sitio o bloqueado: el estilo cambia igual, solo que no se recuerda.
  }
}

/** El estilo que se ve: el elegido o, sin elección, el del dispositivo. */
export function shownStyle(chosen: Style | null, darkDevice: boolean): Style {
  return chosen ?? (darkDevice ? "onix" : "azul");
}

/** Lo mínimo de `document.documentElement` que hace falta; así se prueba sin navegador. */
export interface StyleTarget {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/** Sin elección no hay atributo, y `tokens.css` sigue el modo claro u oscuro del dispositivo. */
export function applyStyle(target: StyleTarget, chosen: Style | null): void {
  if (chosen === null) target.removeAttribute("data-estilo");
  else target.setAttribute("data-estilo", chosen);
}
