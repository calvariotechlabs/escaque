// Textos y decisiones del estado de la partida, el resultado y la celebración.
// Diseño: láminas «Nuevo · Partida …» del lienzo (docs/design/lienzo, issue #109). Sin DOM: se prueba en Node.
import type { Color, GameStatus } from "../core/index.js";
import { ENGINE_NAME, resultMessage } from "./notation.js";
import { LEVEL_NAME, type GameSetup } from "./settings.js";

const SIDE: Readonly<Record<Color, string>> = { w: "blancas", b: "negras" };

export interface StatusInput {
  readonly status: GameStatus;
  readonly turn: Color;
  readonly inCheck: boolean;
  /** Tu color contra la máquina; `null` a dos jugadores. */
  readonly player: Color | null;
  readonly thinking: boolean;
  /** La máquina ya tarda lo bastante como para enseñar que piensa. */
  readonly slow: boolean;
  /** Última jugada de la máquina en español, si es la última de la partida. */
  readonly machineSan: string | null;
  readonly lead: { readonly color: Color | null; readonly points: number };
}

/** Título grande y detalle del estado; `san` va destacada y `rest` no cabe en las pantallas pequeñas. */
export interface StatusView {
  readonly title: string;
  readonly before: string;
  readonly san: string;
  readonly rest: string;
  readonly tone: "turno" | "piensa";
}

export function statusView(input: StatusInput): StatusView {
  const { status, turn, inCheck, player } = input;
  const view = (title: string, before = "", san = "", rest = ""): StatusView => ({ title, before, san, rest, tone: "turno" });
  const finished = finishedParts(status);
  if (finished !== null) return view(finished.title, finished.text);
  if (player === null) return inCheck ? view("Jaque.", `Juegan las ${SIDE[turn]}: sal del jaque.`) : view(`Juegan las ${SIDE[turn]}.`);
  if (turn !== player) {
    if (!input.thinking) return view(`Juegan las ${SIDE[turn]}.`);
    return { ...view("Pensando.", `${ENGINE_NAME} busca su jugada.`), tone: input.slow ? "piensa" : "turno" };
  }
  const title = inCheck ? "Jaque." : "Te toca.";
  if (input.machineSan === null) return view(title, inCheck ? "Protege a tu rey." : `Mueves con las ${SIDE[player]}.`);
  return view(title, `${ENGINE_NAME} ha jugado `, input.machineSan, inCheck ? ". Protege a tu rey." : leadText(input.lead, player));
}

function leadText(lead: StatusInput["lead"], player: Color): string {
  if (lead.color === null) return ".";
  const points = `${lead.points} ${lead.points === 1 ? "punto" : "puntos"} por delante.`;
  return lead.color === player ? `. Vas ${points}` : ` y va ${points}`;
}

/** Qué partida es, para el menú «Más opciones». */
export function gameDescription(setup: GameSetup): string {
  if (setup.mode === "dos") return "Dos jugadores en este dispositivo. La partida se guarda aquí mismo.";
  return `Juegas con ${SIDE[setup.player]} contra ${ENGINE_NAME}, nivel ${LEVEL_NAME[setup.level]}. La partida se guarda en este dispositivo.`;
}

const DRAW_CAUSE: Readonly<Record<Exclude<GameStatus["kind"], "ongoing" | "checkmate">, string>> = {
  stalemate: "Por ahogado.",
  "insufficient-material": "Por material insuficiente.",
  "fifty-move": "Por la regla de los 50 movimientos.",
  "threefold-repetition": "Por triple repetición.",
};

/** Partida terminada (estado de dos jugadores): título grande y causa. `null` si sigue en marcha. */
export function finishedParts(status: GameStatus): { title: string; text: string } | null {
  if (status.kind === "ongoing") return null;
  if (status.kind === "checkmate") return { title: "Jaque mate.", text: `Ganan las ${SIDE[status.winner]}.` };
  return { title: "Tablas.", text: DRAW_CAUSE[status.kind] };
}

export type ResultKind = "gana" | "pierde" | "tablas";

/** Resultado contra la máquina: tipo (decide la celebración), antetítulo, título y texto. */
export function resultView(status: GameStatus, player: Color): { kind: ResultKind; kicker: string; title: string; text: string } | null {
  const message = resultMessage(status, player);
  if (message === null) return null;
  if (status.kind === "checkmate" && status.winner === player) return { kind: "gana", kicker: "Victoria", ...message };
  if (status.kind === "checkmate") return { kind: "pierde", kicker: "Derrota", title: message.title, text: `${message.text} En el repaso verás dónde cambió la partida.` };
  return { kind: "tablas", kicker: "Empate", ...message };
}

/**
 * Celebrar solo al pasar a «has ganado» mientras se juega, y una vez por partida. `previous` es
 * `undefined` en el primer pintado (al abrir una partida guardada que ya había terminado no se celebra).
 * `alreadyCelebrated`: esta partida ya mostró su victoria (volver a la última jugada desde la lista,
 * o Deshacer y Rehacer, no la repite).
 */
export function shouldCelebrate(previous: ResultKind | null | undefined, next: ResultKind | null, alreadyCelebrated = false): boolean {
  return !alreadyCelebrated && previous !== undefined && previous !== "gana" && next === "gana";
}

/** Escaques que saltan al ganar (sus trayectorias están en partida.css). */
export const CONFETTI_COUNT = 10;
