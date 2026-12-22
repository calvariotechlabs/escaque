// Invariantes del coach sobre posiciones generadas (issue #108) y los fallos que destaparon.
//
// Las pruebas de coherencia miran jugadas escogidas. Aquí `casosDeBarrido` genera
// posiciones que nadie ha escogido y `checkInvariants` comprueba que ningún informe se
// contradice ni contradice a las reglas. `npm run coach:barrido` hace lo mismo con miles.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { START_FEN } from "../src/core/index.js";
import { analyzeMove, checkInvariants } from "../src/coach/index.js";
import type { CoachGame, CoachReport } from "../src/coach/index.js";
import { casosDeBarrido, comprobarCaso } from "../tools/barrido-core.js";

const DEPTH4 = { limits: { maxDepth: 4 } } as const;

const texts = (report: CoachReport): string => [report.summary, report.why, ...report.findings.map((f) => f.message)].join(" | ");

function coherent(game: CoachGame, uci: string): CoachReport {
  const report = analyzeMove(game, uci, DEPTH4);
  assert.deepEqual(checkInvariants(report, game), [], texts(report));
  return report;
}

describe("barrido de invariantes del coach", () => {
  it("la misma semilla da los mismos casos", () => {
    assert.deepEqual(casosDeBarrido(7, 5), casosDeBarrido(7, 5));
  });

  for (const [name, seeds] of [
    ["partidas desde la posición inicial", [0, 2, 4, 6, 8]],
    ["finales con pocas piezas", [1, 3, 5, 7, 9, 11, 13, 15]],
  ] as const) {
    it(`${name}: ningún informe se contradice`, () => {
      const problems: string[] = [];
      for (const seed of seeds) {
        for (const caso of casosDeBarrido(seed, 12)) {
          const bad = comprobarCaso(caso, 3);
          if (bad !== null) problems.push(`semilla ${seed}, tras ${caso.game.moves!.length}, ${bad.report.move.san}: ${bad.violaciones.join("; ")} | ${texts(bad.report)}`);
        }
      }
      assert.deepEqual(problems, []);
    });
  }
});

describe("fallos que destapó el barrido", () => {
  it("no culpa a la jugada de una pieza que también se pierde con la recomendada", () => {
    // Con Ag2, la que recomienda, las negras también capturan el peón de b4: no es lo que hace
    // mala a Ce4. Antes: «Ce4 deja el peón sin protección.»
    const report = coherent({ fen: "r2qkbnr/ppp1pppp/n2p4/8/1P4b1/2N3P1/P1PPPP1P/R1BQKBNR w KQkq - 2 4" }, "c3e4");
    assert.equal(report.alternative?.uci, "f1g2");
    assert.deepEqual(report.findings, [], texts(report));
  });

  it("sí avisa si la recomendada defiende la pieza, aunque el rival la pueda cambiar", () => {
    // Ae3 defiende el caballo de f4: …Axf4 pasa a ser un cambio. Con Ab4 se pierde.
    const report = coherent({ fen: "4k3/ppp2ppp/3b4/8/5N2/P7/1PPB2P1/4K3 w - - 0 1" }, "d2b4");
    assert.equal(report.summary, "Ab4 deja el caballo sin protección.");
  });

  it("sí avisa si con la recomendada la pieza también cuelga pero da igual, porque se gana", () => {
    // Dh6 da mate en 2: que las negras puedan tomar el caballo no importa. Con De1 se pierde sin más.
    const report = coherent({ fen: "1r4k1/5p1p/5Pp1/1p6/N7/8/3Q1PPP/6K1 w - - 0 1" }, "d2e1");
    assert.deepEqual(report.findings.map((f) => f.kind === "pieza-colgando" && f.square), ["a4"], texts(report));
  });

  it("un mate encontrado antes de tiempo vale aunque su búsqueda acabe a menos profundidad", () => {
    const report = coherent({ fen: "4k3/4p3/4P1P1/4N2R/5K2/8/8/R2q4 b - - 1 60" }, "d1g4");
    assert.equal(report.summary, "Dg4+ permite mate en 3.");
    assert.equal(report.verdict, "error");
  });

  it("con repeticiones en la partida valora la posición igual que sin ellas (R-3)", () => {
    const fen = "6k1/5ppp/8/3q4/8/8/5PPP/6K1 w - - 0 1";
    const fresh = coherent({ fen }, "h2h3");
    const repeated = coherent({ fen, moves: ["g1f1", "g8f8", "f1g1", "f8g8"] }, "h2h3");
    assert.equal(repeated.verdict, fresh.verdict, `${repeated.before.text} → ${repeated.after.text}`);
    assert.ok(repeated.before.cp < -500, repeated.before.text);
  });

  it("explica las tablas por triple repetición (R-4)", () => {
    const fen = "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1";
    const shuffle = ["d1d2", "g8f8", "d2d1", "f8g8"];
    const report = coherent({ fen, moves: [...shuffle, "d1d2", "g8f8", "d2d1"] }, "f8g8");
    assert.equal(report.summary, "Rg8 repite la posición por tercera vez: la partida acaba en tablas.");
  });

  it("explica las tablas por la regla de las 50 jugadas (R-4)", () => {
    const report = coherent({ fen: "2k5/8/8/8/8/3Q4/8/3K4 w - - 99 90" }, "d1d2");
    assert.equal(report.summary, "Con Rd2 van 50 jugadas sin capturas ni avances de peón: la partida acaba en tablas.");
  });

  it("explica las tablas por material insuficiente", () => {
    const report = coherent({ fen: "8/8/4k3/8/8/8/1p6/K7 w - - 0 1" }, "a1b2");
    assert.equal(report.summary, "Tras Rxb2 no quedan piezas para dar mate: la partida acaba en tablas.");
  });

  it("si las tablas echan a perder una victoria, el «por qué» dice la regla", () => {
    const fen = "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1";
    const moves = ["d1d3", "g8f8", "d3d2", "f8g8", "d2d3", "g8f8", "d3d2", "f8g8"];
    const report = coherent({ fen, moves }, "d2d3");
    assert.equal(report.verdict, "error-grave", texts(report));
    assert.match(report.why, /^Cuando la misma posición sale tres veces, la partida es tablas\. Con \S+, .+ frente a 0,0\.$/);
  });

  it("el análisis no se dispara aunque la jugada hecha abra una búsqueda enorme", () => {
    // El motor mira el reloj cada 1.024 nodos: contar las lecturas mide el trabajo sin
    // depender del equipo. Antes, unos 10 millones de nodos.
    let reads = 0;
    const now = (): number => (reads++, 0);
    // …Rc4 repite por tercera vez y salva la partida: la búsqueda de antes llega gratis a
    // profundidad 12, y la de la jugada hecha tenía que llegar a la misma.
    const moves = ["b4c4", "f8e8", "c4b4", "e8f8", "b4c4", "g3h2", "c4b3", "h2g3"];
    const game = { fen: "N4R2/8/5K2/8/1k6/6B1/8/8 b - - 26 76", moves };
    const report = analyzeMove(game, "b3b2", { ...DEPTH4, now });
    assert.deepEqual([report.before.text, report.best.uci, report.verdict], ["0,0, igualdad", "b3c4", "error-grave"]);
    assert.ok(reads < 1000, `${reads} lecturas del reloj`);
  });
});

describe("checkInvariants contrasta el informe con las reglas", () => {
  it("«pone a salvo» vale si la pieza queda defendida, aunque la línea intercale otra jugada", () => {
    // Tras Cf6, hxg4 se contesta con …Cxg4; el motor prefiere intercalar …d6.
    const report = coherent({ fen: "r1bqkbnr/pppppp1p/n7/2P5/3P1Bp1/Q5PP/PP2PP2/RN2KBNR b KQkq - 6 8" }, "g8f6");
    assert.equal(report.summary, "Cf6 pone a salvo el peón de g4, que estaba atacado por el peón de h3.");
  });

  it("«pone a salvo» no vale si el rival captura la pieza gratis", () => {
    const game = { fen: "4k3/8/8/3p4/4N3/8/4P3/4K3 w - - 0 1" };
    const report = coherent(game, "e2e3");
    const lie = { ...report, summary: "e3 pone a salvo el caballo de e4, que estaba atacado por el peón de d5." };
    assert.ok(checkInvariants(lie, game).some((p) => p.endsWith("el rival la captura gratis")), checkInvariants(lie, game).join("; "));
  });

  const game = { fen: START_FEN, moves: ["f2f3", "e7e5"] };
  const good = analyzeMove(game, "g2g4", DEPTH4);
  const flags = (changes: Partial<CoachReport>, text: string, base = good, of: CoachGame = game): void => {
    const violations = checkInvariants({ ...base, ...changes }, of);
    assert.ok(violations.some((v) => v.includes(text)), violations.join("; "));
  };

  it("un mate en 1 del rival que el informe no ve", () => {
    flags({ after: { cp: -70, mate: null, text: "−0,7 a favor de las negras" } }, "el rival tiene mate en 1");
  });

  it("un mate en 1 propio sin aviso", () => {
    const own = { fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1" };
    flags({ findings: [] }, "ningún aviso", analyzeMove(own, "g1g2", DEPTH4), own);
  });

  it("un veredicto mejor o peor que el que dan las evaluaciones", () => {
    const report = analyzeMove({ fen: START_FEN }, "f2f3", DEPTH4);
    const other = report.verdict === "error-grave" ? "imprecision" : "error-grave";
    flags({ verdict: other }, "las evaluaciones dan", report, { fen: START_FEN });
  });

  it("una línea que no empieza por la jugada de la que habla", () => {
    flags({ line: "2. a3 a6" }, "la línea del panel empieza por");
    flags({ lines: { ...good.lines, played: ["a2a3"] } }, "la línea de la jugada hecha");
  });

  it("un mate escrito que no acaba en mate", () => {
    flags({ why: "Tras g4, las negras dan mate en 1: 2… Dh4." }, "no acaba en mate");
  });
});
