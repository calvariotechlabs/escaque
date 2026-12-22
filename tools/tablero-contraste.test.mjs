// Contraste de los nueve estilos (issue #109): los gráficos del tablero cumplen WCAG 1.4.11 (3:1) y los textos de la interfaz, 1.4.3 (4,5:1).
// Lee los colores de src/ui/tokens.css, que es la fuente, así que un cambio de color que baje del mínimo falla aquí.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STYLES } from "../dist/src/ui/estilos.js";

const tokens = readFileSync(new URL("../src/ui/tokens.css", import.meta.url), "utf8");
const board = readFileSync(new URL("../src/ui/board.css", import.meta.url), "utf8");

function block(selector) {
  const start = tokens.indexOf(selector + " {");
  assert.notEqual(start, -1, `falta ${selector} en tokens.css`);
  return tokens.slice(start, tokens.indexOf("}", start));
}
function vars(text) {
  return Object.fromEntries([...text.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}
const base = vars(block(":root"));
const THEMES = Object.fromEntries(STYLES.map((id) => [id, id === "azul" ? base : { ...base, ...vars(block(`:root[data-estilo="${id}"]`)) }]));

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const lum = (c) => {
  const [r, g, b] = rgb(c).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** Los colores de un relleno: uno si es liso, varios si es un degradado. */
const colors = (value) => value.match(/#[0-9a-f]{6}/g) ?? [];
function atLeast(minimum, front, back, what) {
  for (const f of colors(front)) for (const b of colors(back)) assert.ok(ratio(f, b) >= minimum, `${what}: ${f} sobre ${b} da ${ratio(f, b).toFixed(2)}`);
}

for (const [name, t] of Object.entries(THEMES)) {
  describe(`estilo ${name}`, () => {
    const squares = { clara: t["square-light"], oscura: t["square-dark"] };
    const ink = { clara: t["board-ink"], oscura: t["board-ink-dark"] };
    it("las dos casillas se distinguen (3:1)", () => atLeast(3, squares.clara, squares.oscura, "casillas"));
    for (const [kind, square] of Object.entries(squares)) {
      it(`las piezas se distinguen de la casilla ${kind}, por su relleno o por su contorno`, () => {
        const best = (...values) => Math.max(...values.map((v) => ratio(v, square)));
        assert.ok(best(t["piece-white"], t["piece-outline-white"]) >= 3, "pieza blanca");
        assert.ok(best(t["piece-black"], t["piece-outline-black"]) >= 3, "pieza negra");
      });
      it(`la coordenada se lee sobre casilla ${kind}`, () => atLeast(4.5, ink[kind], square, "coordenada"));
      it(`el punto de destino y el foco se ven sobre casilla ${kind}, por la tinta o por el halo`, () => {
        assert.ok(Math.max(ratio(t["board-ink"], square), ratio(t["board-halo"], square)) >= 3);
      });
    }
    it("las dos piezas se distinguen entre sí", () => atLeast(4.5, t["piece-white"], t["piece-black"], "piezas"));
    it("la tinta y el halo del tablero se distinguen", () => atLeast(3, t["board-halo"], t["board-ink"], "halo"));
    it("el borde de la última jugada y de la selección se ve sobre su relleno", () => {
      atLeast(3, t["board-ink"], t["mark-from"], "origen");
      atLeast(3, t["board-ink"], t["mark-to"], "destino");
      atLeast(3, t["sobre-acento"], t["acento"], "elegida");
    });
    it("las flechas se ven sobre su borde claro", () => {
      atLeast(3, t["board-ink"], "#ffffff", "mejor");
      atLeast(3, t["arrow-yours"], "#ffffff", "tuya");
    });
    it("todos los textos de la interfaz llegan a 4,5:1", () => {
      atLeast(4.5, t["tinta"], t["fondo-1"], "texto sobre el fondo");
      atLeast(4.5, t["tinta"], t["fondo-2"], "texto sobre la otra casilla del fondo");
      atLeast(4.5, t["tinta"], t["panel"], "texto sobre panel");
      atLeast(4.5, t["tinta-2"], t["panel-2"], "texto sobre panel 2");
      atLeast(4.5, t["sobre-fuerte"], t["fuerte"], "texto sobre fuerte");
      atLeast(4.5, t["sobre-acento"], t["acento"], "texto sobre acento");
      atLeast(4.5, t["sobre-turno"], t["turno"], "texto sobre turno");
    });
  });
}

it("sin elegir nada, el modo oscuro enseña exactamente Ónix", () => {
  assert.deepEqual({ ...base, ...vars(block(":root:not([data-estilo])")) }, THEMES.onix);
});

describe("reglas del tablero", () => {
  it("el punto de destino y la captura no son translúcidos y llevan halo", () => {
    for (const re of [/\[data-marks~="target"\]:not\(\[data-marks~="capture"\]\)::after\{[^}]*\}/, /\[data-marks~="capture"\]::after\{[^}]*\}/]) {
      const rule = board.match(re)?.[0] ?? "";
      assert.ok(rule.includes("--board-halo"), "sin halo");
      assert.ok(!/opacity/.test(rule), "no debe ser translúcido");
    }
  });
  it("el jaque y el foco llevan anillo doble", () => {
    assert.match(board, /\[data-marks~="check"\]::before\{[^}]*--mark-check[^}]*box-shadow/);
    assert.match(board, /\.casilla:focus-visible\{[^}]*--board-halo/);
  });
});
