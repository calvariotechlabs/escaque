// Piezas de ajedrez en SVG, dibujadas a mano para Escaque (diseño propio: no se
// copia ningún juego de piezas existente). Siluetas planas y anchas sobre una
// peana común, con un contorno que las separa de la casilla (issue #109).
//
// Todas comparten viewBox 0 0 80 80. No usan atributos `style` ni scripts: el
// color sale de degradados definidos una vez por documento (`pieceDefsSvg`) y
// de clases CSS (`board.css`), compatible con una CSP estricta. En los estilos
// planos las paradas del degradado son del mismo color.
import type { Color, PieceType } from "../core/index.js";

/** Identificadores de los degradados; deben existir en el documento (ver `pieceDefsSvg`). */
export const GRADIENT_ID: Readonly<Record<Color, string>> = {
  w: "escaque-grad-blancas",
  b: "escaque-grad-negras",
};

/** Peana común a todas las piezas. */
const BASE = `<path d="M14 60h52v12H14z"/>`;

/** Cuerpo de cada pieza. Los huecos (la ranura del alfil, el ojo del caballo) son agujeros de verdad (evenodd). */
const BODY: Readonly<Record<PieceType, string>> = {
  p: `<path d="M22 60A18 22 0 0 1 58 60Z"/><circle cx="40" cy="28" r="12"/>`,
  r: `<path d="M19 12h10v8h6v-8h10v8h6v-8h10v22h-6v26H25V34h-6z"/>`,
  n: `<path fill-rule="evenodd" d="M62 60V36C62 19 50 9 36 9L34 3L25 14L12 36L20 45L35 40C35 48 24 50 22 60ZM35 19a3.6 3.6 0 1 0 .01 0Z"/>`,
  b: `<path fill-rule="evenodd" d="M40 6C59 22 62 40 52 50L50 60H30L28 50C18 40 21 22 40 6ZM47 22L31 40L36 45L52 27Z"/>`,
  q: `<path d="M9 18L26 36L40 9L54 36L71 18L61 60H19Z"/><circle cx="9" cy="16" r="5"/><circle cx="40" cy="8" r="5"/><circle cx="71" cy="16" r="5"/>`,
  k: `<path d="M36 3h8v7h8v8h-8v9h-8v-9h-8v-8h8z"/><path d="M12 40A14 14 0 0 1 40 36A14 14 0 0 1 68 40C68 50 59 52 58 60H22C21 52 12 50 12 40Z"/>`,
};

const NAMES: Readonly<Record<PieceType, { name: string; feminine: boolean }>> = {
  p: { name: "peón", feminine: false },
  n: { name: "caballo", feminine: false },
  b: { name: "alfil", feminine: false },
  r: { name: "torre", feminine: true },
  q: { name: "dama", feminine: true },
  k: { name: "rey", feminine: false },
};

/** Nombre en español con el género correcto: «torre negra», «peón blanco». */
export function pieceName(color: Color, type: PieceType): string {
  const { name, feminine } = NAMES[type];
  const adjective = color === "w" ? "blanc" : "negr";
  return `${name} ${adjective}${feminine ? "a" : "o"}`;
}

/** Piezas en el orden en que se muestran: las seis de cada bando. */
export const PIECE_TYPES: readonly PieceType[] = ["k", "q", "r", "b", "n", "p"];

/**
 * Marcado SVG de una pieza (decorativo: el nombre accesible lo da la casilla
 * que la contiene). Necesita `pieceDefsSvg()` presente en el documento.
 */
export function pieceMarkup(color: Color, type: PieceType): string {
  return (
    `<svg class="pieza pieza--${color}" viewBox="0 0 80 80" aria-hidden="true" focusable="false">` +
    `<g fill="url(#${GRADIENT_ID[color]})">${BODY[type]}${BASE}</g></svg>`
  );
}

/** Silueta de una pieza como icono, en el color del texto (niveles, tarjetas de lección). Decorativa. */
export function pieceIcon(type: PieceType): string {
  return `<svg class="icono-pieza" viewBox="0 0 80 80" aria-hidden="true" focusable="false"><g fill="currentColor">${BODY[type]}${BASE}</g></svg>`;
}

/**
 * SVG oculto con los degradados de las piezas; se inserta una vez por documento.
 * Las paradas leen los tokens `piece-*` mediante las clases `gw-*` y `gb-*` de
 * `board.css`, así que no llevan colores ni atributos `style` (CSP estricta).
 */
export function pieceDefsSvg(): string {
  return (
    `<svg id="escaque-defs" width="0" height="0" focusable="false" aria-hidden="true" class="oculto"><defs>` +
    `<linearGradient id="${GRADIENT_ID.w}" x1="0" y1="0" x2="1" y2="1">` +
    `<stop class="gw-0" offset="0"/><stop class="gw-1" offset="1"/></linearGradient>` +
    `<linearGradient id="${GRADIENT_ID.b}" x1="0" y1="0" x2="1" y2="1">` +
    `<stop class="gb-0" offset="0"/><stop class="gb-1" offset=".5"/><stop class="gb-2" offset="1"/></linearGradient>` +
    `</defs></svg>`
  );
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Inserta los degradados en el documento si aún no están. */
export function installPieceDefs(doc: Document = document): void {
  if (doc.getElementById("escaque-defs")) return;
  const holder = doc.createElement("div");
  holder.innerHTML = pieceDefsSvg();
  const defs = holder.firstElementChild;
  if (defs) doc.body.prepend(defs);
}

/** Elemento SVG de una pieza, listo para insertar (p. ej. al arrastrar). */
export function pieceSvg(color: Color, type: PieceType, doc: Document = document): SVGSVGElement {
  installPieceDefs(doc);
  const holder = doc.createElementNS(SVG_NS, "svg");
  holder.innerHTML = pieceMarkup(color, type);
  return holder.firstElementChild as SVGSVGElement;
}
