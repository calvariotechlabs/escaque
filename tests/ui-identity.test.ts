// Identidad visual (CAL-398): textos y decisiones de los microdetalles. Lo visual está en src/ui/partida.css.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gameDescription, statusView, finishedParts, resultView, shouldCelebrate, CONFETTI_COUNT } from "../src/ui/identity.js";

const ongoing = { kind: "ongoing" } as const;
const mateW = { kind: "checkmate", winner: "w" } as const;

const NONE = { color: null, points: 0 } as const;
const base = { status: ongoing, turn: "w", inCheck: false, player: "w", thinking: false, slow: false, machineSan: null, lead: NONE } as const;
const text = (v: { before: string; san: string; rest: string }): string => v.before + v.san + v.rest;

describe("estado de la partida: título y detalle", () => {
  it("te toca: qué ha jugado la máquina y quién va por delante", () => {
    assert.deepEqual(statusView(base), { title: "Te toca.", before: "Mueves con las blancas.", san: "", rest: "", tone: "turno" });
    const reply = statusView({ ...base, machineSan: "Rxf7", lead: { color: "b", points: 2 } });
    assert.deepEqual(reply, { title: "Te toca.", before: "Alfil Beta ha jugado ", san: "Rxf7", rest: " y va 2 puntos por delante.", tone: "turno" });
    assert.equal(text(statusView({ ...base, machineSan: "e5", lead: { color: "w", points: 1 } })), "Alfil Beta ha jugado e5. Vas 1 punto por delante.");
    assert.equal(text(statusView({ ...base, machineSan: "e5" })), "Alfil Beta ha jugado e5.");
  });

  it("en jaque lo dice el título y el detalle dice qué hacer", () => {
    const view = statusView({ ...base, inCheck: true, machineSan: "Dh4+" });
    assert.equal(view.title, "Jaque.");
    assert.equal(text(view), "Alfil Beta ha jugado Dh4+. Protege a tu rey.");
  });

  it("mientras mueve la máquina: «Pensando.», y el aspecto cambia solo si tarda", () => {
    const quick = statusView({ ...base, turn: "b", thinking: true });
    assert.equal(quick.title, "Pensando.");
    assert.equal(quick.tone, "turno");
    assert.equal(statusView({ ...base, turn: "b", thinking: true, slow: true }).tone, "piensa");
  });

  it("si la máquina no piensa (falló o se mira una jugada pasada), dice de quién es el turno", () => {
    assert.equal(statusView({ ...base, turn: "b" }).title, "Juegan las negras.");
  });

  it("dos jugadores: el turno, y en jaque qué hacer", () => {
    assert.equal(statusView({ ...base, player: null }).title, "Juegan las blancas.");
    const check = statusView({ ...base, player: null, turn: "b", inCheck: true });
    assert.equal(check.title, "Jaque.");
    assert.equal(text(check), "Juegan las negras: sal del jaque.");
  });

  it("al terminar, el resultado y la causa", () => {
    const view = statusView({ ...base, player: null, status: mateW, turn: "b", inCheck: true });
    assert.equal(view.title, "Jaque mate.");
    assert.equal(text(view), "Ganan las blancas.");
  });
});

describe("qué partida es (menú «Más opciones»)", () => {
  it("dice el color, el nivel y dónde se guarda", () => {
    assert.equal(gameDescription({ mode: "maquina", level: "medio", player: "w" }), "Juegas con blancas contra Alfil Beta, nivel Medio. La partida se guarda en este dispositivo.");
    assert.equal(gameDescription({ mode: "dos" }), "Dos jugadores en este dispositivo. La partida se guarda aquí mismo.");
  });
});

describe("fin de partida en el estado (dos jugadores)", () => {
  it("título grande y causa", () => {
    assert.deepEqual(finishedParts(mateW), { title: "Jaque mate.", text: "Ganan las blancas." });
    assert.deepEqual(finishedParts({ kind: "checkmate", winner: "b" }), { title: "Jaque mate.", text: "Ganan las negras." });
    assert.deepEqual(finishedParts({ kind: "stalemate" }), { title: "Tablas.", text: "Por ahogado." });
    assert.deepEqual(finishedParts({ kind: "insufficient-material" }), { title: "Tablas.", text: "Por material insuficiente." });
    assert.deepEqual(finishedParts({ kind: "fifty-move" }), { title: "Tablas.", text: "Por la regla de los 50 movimientos." });
    assert.deepEqual(finishedParts({ kind: "threefold-repetition" }), { title: "Tablas.", text: "Por triple repetición." });
    assert.equal(finishedParts(ongoing), null);
  });
});

describe("resultado contra la máquina", () => {
  it("ganar: victoria", () => {
    assert.deepEqual(resultView(mateW, "w"), { kind: "gana", kicker: "Victoria", title: "Has ganado.", text: "Jaque mate. Ganan las blancas." });
  });

  it("perder: derrota, y sugiere el repaso", () => {
    assert.deepEqual(resultView(mateW, "b"), {
      kind: "pierde",
      kicker: "Derrota",
      title: "Has perdido.",
      text: "Jaque mate. Ganan las blancas. En el repaso verás dónde cambió la partida.",
    });
  });

  it("tablas: empate", () => {
    assert.deepEqual(resultView({ kind: "threefold-repetition" }, "w"), { kind: "tablas", kicker: "Empate", title: "Tablas.", text: "Tablas por triple repetición." });
  });

  it("sin terminar, nada", () => {
    assert.equal(resultView(ongoing, "w"), null);
  });
});

describe("celebración", () => {
  it("solo al pasar a «has ganado» durante la partida", () => {
    assert.equal(shouldCelebrate(null, "gana"), true);
    assert.equal(shouldCelebrate("gana", "gana"), false, "no se repite al repintar");
    assert.equal(shouldCelebrate(null, "pierde"), false);
    assert.equal(shouldCelebrate(null, "tablas"), false);
    assert.equal(shouldCelebrate(null, null), false);
    assert.equal(shouldCelebrate(undefined, "gana"), false, "al abrir una partida ya terminada no se celebra");
    assert.equal(shouldCelebrate(null, "gana", true), false, "volver a la última jugada de una partida ya celebrada no la repite");
  });

  it("diez escaques", () => {
    assert.equal(CONFETTI_COUNT, 10);
  });
});
