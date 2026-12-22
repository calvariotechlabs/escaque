// Barrido de invariantes del coach sobre posiciones generadas (ver barrido-core.ts).
//
//   npm run coach:barrido                                  (100 partidas, todas sus posiciones, a la profundidad del coach)
//   npm run coach:barrido -- --partidas 400 --desde 1000 --salto 4 --profundidad 2
//
// Acaba con código 1 si algún informe se contradice, y escribe cómo repetir cada caso.
import { COACH_LIMITS } from "../src/coach/index.js";
import { Position } from "../src/core/index.js";
import { casosDeBarrido, comprobarCaso } from "./barrido-core.js";
import { nodeProcess } from "./node.js";

const proc = nodeProcess();

function leerOpciones(argv: readonly string[]): Record<"partidas" | "desde" | "salto" | "profundidad", number> {
  const out = { partidas: 100, desde: 0, salto: 1, profundidad: COACH_LIMITS.maxDepth };
  for (let i = 0; i < argv.length; i += 2) {
    const clave = argv[i]?.replace(/^--/, "") ?? "";
    const valor = Number(argv[i + 1]);
    if (!(clave === "partidas" || clave === "desde" || clave === "salto" || clave === "profundidad") || !Number.isSafeInteger(valor) || valor < (clave === "desde" ? 0 : 1)) {
      throw new Error("Uso: npm run coach:barrido -- [--partidas N] [--desde semilla] [--salto N] [--profundidad N]");
    }
    out[clave] = valor;
  }
  return out;
}

const opciones = leerOpciones(proc.argv.slice(2));
let analisis = 0;
let malos = 0;
for (let semilla = opciones.desde; semilla < opciones.desde + opciones.partidas; semilla++) {
  for (const caso of casosDeBarrido(semilla, opciones.salto)) {
    analisis++;
    const mal = comprobarCaso(caso, opciones.profundidad);
    if (mal === null) continue;
    malos++;
    const position = Position.fromFen(caso.game.fen);
    for (const uci of caso.game.moves ?? []) position.makeMove(position.moveFromUci(uci)!);
    const { report } = mal;
    proc.stdout.write(`${mal.violaciones.map((v) => `✗ ${v}`).join("\n")}\n  semilla ${semilla}, media jugada ${caso.game.moves?.length ?? 0}: ${position.toFen()} ${caso.uci}\n`);
    proc.stdout.write(`  ${report.title}. ${report.summary} | ${report.why} | ${report.findings.map((f) => f.message).join(" ")} | ${report.before.text} → ${report.after.text}\n`);
  }
  proc.stderr.write(`semilla ${semilla}: ${analisis} informes, ${malos} con contradicciones\n`);
}
proc.stdout.write(`${analisis} informes de ${opciones.partidas} partidas (semillas ${opciones.desde} a ${opciones.desde + opciones.partidas - 1}): ${malos} con contradicciones.\n`);
if (malos > 0) proc.exitCode = 1;
