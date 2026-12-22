// Cuánto acierta el coach (issue #108): muestra de partidas y métricas.
//
// El banco (banco-core.ts) usa posiciones difíciles escogidas a mano: sirve para comparar
// versiones, no para saber cuántas veces acierta en una partida normal. Esta muestra sale de
// partidas completas con errores de aficionado, sin escoger ninguna posición, y cada jugada
// hecha se compara con la valoración de Stockfish (bench/referencia-muestra.json).
import { Position, START_FEN, createRandom, moveToUci } from "../src/core/index.js";
import { TranspositionTable, chooseMove, search } from "../src/engine/index.js";
import type { Verdict } from "../src/coach/index.js";
import { calidad } from "./banco-core.js";
import type { PosicionReferencia } from "./banco-core.js";

export interface PosicionMuestra {
  readonly id: string;
  readonly fen: string;
  /** Jugada hecha en la partida: la que juzga el coach. */
  readonly jugada: string;
}

export interface Muestra {
  readonly descripcion: string;
  readonly posiciones: readonly PosicionMuestra[];
}

export const POSICIONES_POR_PARTIDA = 4;
/** Las primeras jugadas son de la apertura elegida; se mira a partir de aquí. */
const PRIMERA_PLY = 6;
const MAX_PLIES = 160;

/**
 * Partida de la semilla, desde una de las `aperturas` (jugadas UCI). Cada bando juega como
 * Fácil o a profundidad 3 (como Medio, sin reloj), y una de cada diez jugadas es al azar.
 */
export function partidaDeMuestra(semilla: number, aperturas: readonly (readonly string[])[]): string[] {
  const random = createRandom(semilla);
  const position = Position.fromFen(START_FEN);
  const table = new TranspositionTable();
  const moves: string[] = [];
  const jugar = (uci: string): void => {
    position.makeMove(position.moveFromUci(uci)!);
    moves.push(uci);
  };
  for (const uci of aperturas[random() % aperturas.length]!) jugar(uci);
  const flojo = { w: random() % 2 === 0, b: random() % 2 === 0 };
  while (moves.length < MAX_PLIES && position.status().kind === "ongoing") {
    if (random() % 10 === 0) {
      const legales = position.legalMoves();
      jugar(moveToUci(legales[random() % legales.length]!));
    } else if (flojo[position.turn]) jugar(chooseMove(position, "facil", { table, random }).best!);
    else jugar(search(position, { maxDepth: 3 }, { table }).best!);
  }
  return moves;
}

/**
 * Hasta `POSICIONES_POR_PARTIDA` posiciones al azar de cada partida. Se descartan las que
 * tienen una sola jugada legal (no hay nada que juzgar) y las que ya habían salido en la
 * partida: Stockfish las valora desde la FEN y no vería la repetición.
 */
export function generarMuestra(partidas: number, aperturas: readonly (readonly string[])[]): PosicionMuestra[] {
  const out: PosicionMuestra[] = [];
  for (let semilla = 1; semilla <= partidas; semilla++) {
    const moves = partidaDeMuestra(semilla, aperturas);
    const position = Position.fromFen(START_FEN);
    const validas: PosicionMuestra[] = [];
    for (const [ply, jugada] of moves.entries()) {
      if (ply >= PRIMERA_PLY && position.legalMoves().length > 1 && position.repetitions() === 0) {
        validas.push({ id: `p${semilla}-${ply}`, fen: position.toFen(), jugada });
      }
      position.makeMove(position.moveFromUci(jugada)!);
    }
    const random = createRandom(semilla ^ 0x2545f491);
    const elegidas = new Set<number>();
    while (elegidas.size < Math.min(POSICIONES_POR_PARTIDA, validas.length)) elegidas.add(random() % validas.length);
    for (const i of [...elegidas].sort((a, b) => a - b)) out.push(validas[i]!);
  }
  return out;
}

export interface FilaAcierto {
  readonly id: string;
  readonly jugada: string;
  readonly coach: Verdict;
  readonly mejorCoach: string;
  readonly referencia: Verdict;
  /** La jugada que el coach da como mejor está a 30 centipeones o menos de la mejor de Stockfish. */
  readonly mejorEquivalente: boolean;
}

export function filaDeAcierto(p: PosicionMuestra, ref: PosicionReferencia, coach: Verdict, mejorCoach: string): FilaAcierto {
  return { id: p.id, jugada: p.jugada, coach, mejorCoach, referencia: calidad(ref, p.jugada).veredicto, mejorEquivalente: calidad(ref, mejorCoach).equivalente };
}

/** Una proporción con su intervalo de confianza del 95 % (Wilson), en tanto por uno. */
export interface Proporcion {
  readonly casos: number;
  readonly total: number;
  readonly desde: number;
  readonly hasta: number;
}

export function proporcion(casos: number, total: number): Proporcion {
  if (total === 0) return { casos, total, desde: 0, hasta: 1 };
  const z = 1.96;
  const p = casos / total;
  const centro = p + (z * z) / (2 * total);
  const margen = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total));
  const redondea = (x: number): number => Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000;
  return { casos, total, desde: redondea((centro - margen) / (1 + (z * z) / total)), hasta: redondea((centro + margen) / (1 + (z * z) / total)) };
}

export const VEREDICTOS: readonly Verdict[] = ["mejor", "buena", "imprecision", "error", "error-grave"];
const esError = (v: Verdict): boolean => v === "error" || v === "error-grave";
const esBuena = (v: Verdict): boolean => v === "mejor" || v === "buena";

export interface ResumenAcierto {
  /** ¿Coinciden en si la jugada es un error (Error o Error grave)? */
  readonly errorONo: Proporcion;
  /** Lo mismo, si el coach nunca dijera «error»: sin esta cifra, la anterior engaña. */
  readonly errorONoSinAvisar: Proporcion;
  readonly mismoVeredicto: Proporcion;
  /** El mismo veredicto o el de al lado en la escala de cinco. */
  readonly aUnPaso: Proporcion;
  /** De los errores según Stockfish, los que el coach llama Error o Error grave. */
  readonly erroresDetectados: Proporcion;
  readonly gravesDetectados: Proporcion;
  /** De los errores según Stockfish, los que el coach llama «Mejor» o «Buena». */
  readonly erroresNoVistos: Proporcion;
  /** De las veces que el coach dice Error o Error grave, las que Stockfish también. */
  readonly avisosAcertados: Proporcion;
  /** De esas mismas veces, las que Stockfish da la jugada por «Mejor» o «Buena». */
  readonly avisosFalsos: Proporcion;
  readonly mejorEquivalente: Proporcion;
  /** Filas: referencia; columnas: coach. */
  readonly matriz: Readonly<Record<Verdict, Readonly<Record<Verdict, number>>>>;
}

export function resumirAcierto(filas: readonly FilaAcierto[]): ResumenAcierto {
  const matriz = Object.fromEntries(VEREDICTOS.map((r) => [r, Object.fromEntries(VEREDICTOS.map((c) => [c, 0]))])) as Record<Verdict, Record<Verdict, number>>;
  for (const f of filas) matriz[f.referencia][f.coach]++;
  const parte = (de: readonly FilaAcierto[], cumple: (f: FilaAcierto) => boolean): Proporcion => proporcion(de.filter(cumple).length, de.length);
  const errores = filas.filter((f) => esError(f.referencia));
  const avisos = filas.filter((f) => esError(f.coach));
  return {
    errorONo: parte(filas, (f) => esError(f.coach) === esError(f.referencia)),
    errorONoSinAvisar: parte(filas, (f) => !esError(f.referencia)),
    mismoVeredicto: parte(filas, (f) => f.coach === f.referencia),
    aUnPaso: parte(filas, (f) => Math.abs(VEREDICTOS.indexOf(f.coach) - VEREDICTOS.indexOf(f.referencia)) <= 1),
    erroresDetectados: parte(errores, (f) => esError(f.coach)),
    gravesDetectados: parte(filas.filter((f) => f.referencia === "error-grave"), (f) => esError(f.coach)),
    erroresNoVistos: parte(errores, (f) => esBuena(f.coach)),
    avisosAcertados: parte(avisos, (f) => esError(f.referencia)),
    avisosFalsos: parte(avisos, (f) => esBuena(f.referencia)),
    mejorEquivalente: parte(filas, (f) => f.mejorEquivalente),
    matriz,
  };
}
