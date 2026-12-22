// Barrido del coach (issue #108): posiciones generadas para comprobar sus invariantes.
//
// El banco mide el coach en 82 posiciones escogidas a mano; las contradicciones que se le
// escaparon (R-1 en #105) estaban en posiciones que nadie había escogido. Aquí se generan
// miles: partidas entre jugadores flojos, con descuidos al azar y vueltas atrás, y finales
// con pocas piezas, donde abundan mates, ahogados, coronaciones y tablas. En cada posición
// se analiza la jugada hecha y otra legal al azar, con su historial, como en la interfaz.
//
// Todo sale de una semilla: la misma semilla da siempre los mismos casos.
import { Position, START_FEN, createRandom, moveToUci } from "../src/core/index.js";
import { analyzeMove, checkInvariants } from "../src/coach/index.js";
import type { CoachGame, CoachReport } from "../src/coach/index.js";
import { TranspositionTable, chooseMove } from "../src/engine/index.js";

export interface Caso {
  readonly semilla: number;
  readonly game: CoachGame;
  readonly uci: string;
}

/** Medias jugadas como mucho en cada partida del barrido. */
const MAX_PLIES = 160;
/** Piezas que se reparten en los finales (sin los reyes). */
const PIEZAS_FINAL = ["q", "r", "r", "b", "n", "p", "p", "p"] as const;

/** Final al azar con 1 a 3 piezas por bando; a veces, cerca de la regla de las 50 jugadas. */
function finalAlAzar(random: () => number): string {
  for (;;) {
    const casillas = new Map<number, string>();
    const poner = (pieza: string): void => {
      for (;;) {
        const casilla = random() % 64;
        const fila = casilla >> 3;
        if (casillas.has(casilla) || (pieza.toLowerCase() === "p" && (fila === 0 || fila === 7))) continue;
        casillas.set(casilla, pieza);
        return;
      }
    };
    poner("K");
    poner("k");
    for (let n = 1 + (random() % 3); n > 0; n--) poner(PIEZAS_FINAL[random() % PIEZAS_FINAL.length]!.toUpperCase());
    for (let n = random() % 4; n > 0; n--) poner(PIEZAS_FINAL[random() % PIEZAS_FINAL.length]!);
    const filas: string[] = [];
    for (let fila = 0; fila < 8; fila++) {
      let texto = "";
      for (let columna = 0; columna < 8; columna++) texto += casillas.get(fila * 8 + columna) ?? "1";
      filas.push(texto.replace(/1+/g, (vacias) => String(vacias.length)));
    }
    const reloj = random() % 4 === 0 ? 80 + (random() % 19) : 0;
    const fen = `${filas.join("/")} ${random() % 2 === 0 ? "w" : "b"} - - ${reloj} 60`;
    try {
      if (Position.fromFen(fen).status().kind === "ongoing") return fen;
    } catch {
      // Reyes juntos o el rival en jaque: se prueba con otra.
    }
  }
}

/** Partida de la semilla: las pares, desde la posición inicial; las impares, un final. */
export function partidaDeBarrido(semilla: number): { fen: string; moves: string[] } {
  const random = createRandom(semilla);
  const fen = semilla % 2 === 0 ? START_FEN : finalAlAzar(random);
  const position = Position.fromFen(fen);
  const table = new TranspositionTable();
  const moves: string[] = [];
  const apertura = fen === START_FEN ? random() % 8 : 0;
  while (moves.length < MAX_PLIES && position.status().kind === "ongoing") {
    let uci: string | null = null;
    const azar = random() % 12;
    if (moves.length < apertura || azar < 2) {
      const legales = position.legalMoves();
      uci = moveToUci(legales[random() % legales.length]!);
    } else if (azar < 4 && moves.length >= 2) {
      // Vuelta atrás: deshace su última jugada si puede. Así salen repeticiones.
      const ultima = moves[moves.length - 2]!;
      const vuelta = position.moveFromUci(ultima.slice(2, 4) + ultima.slice(0, 2));
      if (vuelta !== null) uci = moveToUci(vuelta);
    }
    uci ??= chooseMove(position, "facil", { table, random }).best!;
    position.makeMove(position.moveFromUci(uci)!);
    moves.push(uci);
  }
  return { fen, moves };
}

/**
 * Casos de una semilla: una de cada `salto` posiciones de su partida, con la jugada
 * hecha y otra legal al azar.
 */
export function casosDeBarrido(semilla: number, salto = 1): Caso[] {
  const { fen, moves } = partidaDeBarrido(semilla);
  const random = createRandom(semilla ^ 0x5bd1e995);
  const position = Position.fromFen(fen);
  const casos: Caso[] = [];
  const desfase = random() % salto;
  for (const [ply, uci] of moves.entries()) {
    if (ply % salto === desfase) {
      const game: CoachGame = { fen, moves: moves.slice(0, ply) };
      const legales = position.legalMoves();
      const otra = moveToUci(legales[random() % legales.length]!);
      casos.push({ semilla, game, uci });
      if (otra !== uci) casos.push({ semilla, game, uci: otra });
    }
    position.makeMove(position.moveFromUci(uci)!);
  }
  return casos;
}

export interface Contradiccion {
  readonly caso: Caso;
  readonly report: CoachReport;
  readonly violaciones: readonly string[];
}

/** Analiza el caso sin reloj (determinista) y devuelve sus contradicciones, o `null` si no hay. */
export function comprobarCaso(caso: Caso, maxDepth: number): Contradiccion | null {
  const report = analyzeMove(caso.game, caso.uci, { limits: { maxDepth } });
  const violaciones = checkInvariants(report, caso.game);
  return violaciones.length === 0 ? null : { caso, report, violaciones };
}
