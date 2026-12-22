// Invariantes del informe del coach (RC-01, CAL-408).
//
// Un informe es coherente si lo que dice cada parte del panel (veredicto,
// «Mejor jugada», «Por qué», avisos y evaluación) no contradice a las demás ni
// a las líneas del motor de las que sale. `checkInvariants` lo comprueba y
// devuelve la lista de violaciones (vacía si todo cuadra). Lo usan las pruebas
// y el banco de posiciones; no corre en la interfaz.
import { Position, moveToUci } from "../core/index.js";
import type { PieceType } from "../core/index.js";
import { expectedPoints, verdictForDrop } from "./analyze.js";
import type { CoachGame, CoachReport } from "./analyze.js";
import { exchangeGain, moveBalance } from "./exchange.js";
import { lineCaptures, materialPlies, shownPlies } from "./explain.js";
import { pawns, spanishSan } from "./text.js";

/** Misma tolerancia que el veredicto «mejor» para jugadas equivalentes. */
const EQUIVALENT_CP = 10;

const NOUNS: Readonly<Record<string, PieceType>> = {
  dama: "q",
  torre: "r",
  torres: "r",
  alfil: "b",
  alfiles: "b",
  caballo: "n",
  caballos: "n",
  "peón": "p",
  peones: "p",
};

/** «gana la dama», «se lleva el alfil», «gana dos peones»: piezas que el texto dice que se capturan. */
const PIECE_CLAIM = /\b(?:gana|se lleva)\s+(?:la|el|un|una|dos|tres|cuatro|cinco|seis|siete|ocho)\s+(dama|torres?|alfil(?:es)?|caballos?|peón|peones)\b/g;

/**
 * Comprueba las invariantes de `report`, el informe de una jugada hecha tras
 * la partida `game` (la misma que recibió `analyzeMove`). Devuelve una frase
 * por cada violación.
 */
export function checkInvariants(report: CoachReport, game: CoachGame): string[] {
  const out: string[] = [];
  const opponent = report.color === "w" ? "b" : "w";
  const shown = `${report.summary} ${report.why}`;
  const all = [report.summary, report.why, ...report.findings.map((f) => f.message)].join(" ");

  // 1. «Mejor jugada» y otra jugada como mejor no van juntas.
  if ((report.verdict === "mejor") !== (report.alternative === null)) {
    out.push(`veredicto «${report.verdict}» con alternativa ${report.alternative?.san ?? "ninguna"}`);
  }
  if (report.alternative !== null && report.alternative.uci === report.move.uci) out.push("la alternativa es la jugada hecha");
  if (report.alternative !== null && report.why === "") out.push("hay alternativa pero no hay «por qué»");
  if (report.summary.includes("elige Alfil Beta") && report.best.uci !== report.move.uci && !report.summary.startsWith("Igual de buena")) {
    out.push("dice que Alfil Beta la elige y no es su primera opción");
  }

  // 2. Con un aviso, un mate o un motivo concreto, nunca «no hay un motivo táctico».
  if (/no hay (?:un )?motivo táctico/i.test(all)) out.push("dice que no hay un motivo táctico");

  // 3. Con mate en contra tras la jugada, ni elogios ni «la diferencia es pequeña».
  if (report.after.mate !== null && report.after.mate.winner === opponent) {
    if (report.category !== "mate") out.push(`mate en contra con categoría «${report.category}»`);
    if (!/mate/i.test(report.summary)) out.push("mate en contra y la frase del veredicto no lo dice");
    if (/\bgana\b|pone a salvo|diferencia .*pequeña|casi tan buena/i.test(shown)) out.push("elogia o resta importancia con mate en contra");
    // Si el mate ya estaba antes de la jugada, alargarlo lo más posible sí puede ser «buena» o «mejor».
    const lostAlready = report.before.mate !== null && report.before.mate.winner === opponent;
    if (!lostAlready && (report.verdict === "mejor" || report.verdict === "buena")) out.push(`permite mate con veredicto «${report.verdict}»`);
  }

  // 4. Ninguna pieza ganada que la línea no capture de verdad.
  const position = replay(game, out);
  const captured = position === null ? new Set<PieceType>() : capturedTypes(report, position, out);
  for (const match of shown.matchAll(PIECE_CLAIM)) {
    const type = NOUNS[match[1]!]!;
    if (!captured.has(type)) out.push(`«${match[0]}» y ninguna línea captura esa pieza`);
  }

  // 4b. La línea del panel llega hasta la última captura que cuenta el texto (H-08).
  if (position !== null) {
    const panelLine = report.alternative === null ? report.lines.played : report.lines.best;
    const needed = shownPlies(position, panelLine);
    const inPanel = report.line.split(" ").filter((token) => token !== "" && !/^\d+[.…]$/.test(token)).length;
    if (inPanel < needed) out.push(`la línea del panel enseña ${inPanel} medias jugadas y el material se cuenta en ${needed}`);
  }

  // 4c. Si el «por qué» cuenta la respuesta del rival, el panel enseña la línea de tu jugada
  //     hasta lo que cuenta el texto, con esa respuesta como respuesta clave (issue #87).
  //     Un mate largo se cuenta sin línea («Tras X, las negras tienen mate en 7.»): no nombra respuesta.
  const tellsReply = report.alternative !== null && /^Tras \S+, /.test(report.why) && !/ mate en \d+\.$/.test(report.why);
  const own = report.refutationLine;
  if (tellsReply && own === null) out.push("el «por qué» cuenta la respuesta del rival y falta la línea de tu jugada");
  if (!tellsReply && own !== null) out.push("hay línea de tu jugada y el «por qué» no cuenta la respuesta del rival");
  if (tellsReply && own !== null) {
    const reply = own.moves[own.key];
    if (own.key !== 1 || reply === undefined || !report.why.includes(reply)) out.push(`la respuesta clave (${reply ?? "ninguna"}) no es la segunda media jugada que nombra el «por qué»`);
    const mate = /mate en (\d+):/.exec(report.why);
    // Un mate se escribe entero en el texto (2 × N medias jugadas desde la tuya, o las que tenga la línea).
    const needed =
      position === null ? 0 : mate !== null ? Math.min(2 * Number(mate[1]), legalPlies(position, report.lines.played)) : materialPlies(position, report.lines.played, 2);
    if (own.moves.length < needed) out.push(`la línea de tu jugada enseña ${own.moves.length} medias jugadas y el texto cuenta ${needed}`);
  }

  if (position !== null && stalemates(position, report.move.uci) && !/\bahoga\b/.test(report.summary)) {
    out.push("la jugada ahoga al rival y la frase del veredicto no dice ahogado");
  }

  if (/nadie gana material/.test(shown) && captured.size > 0) out.push("dice que nadie gana material y las líneas capturan");

  // 5. Los números del texto son los del panel.
  for (const match of shown.matchAll(/(?:baja|diferencia es de) (\d+,\d) peones/g)) {
    if (match[1] !== pawns(report.loss)) out.push(`el texto dice ${match[1]!} peones y la pérdida es ${pawns(report.loss)}`);
  }
  const mateScores = report.before.mate !== null || report.after.mate !== null;
  if (report.verdict === "mejor" && report.best.uci !== report.move.uci && !mateScores && report.loss > EQUIVALENT_CP) {
    out.push(`«mejor» con una pérdida de ${report.loss} centipeones`);
  }
  if ((report.verdict === "error" || report.verdict === "error-grave") && report.loss === 0) out.push(`«${report.verdict}» sin pérdida`);

  // 6. Un aviso de material confirmado no es «buena» ni «mejor».
  const materialFinding = report.findings.some((f) => f.kind === "pieza-colgando" || f.kind === "captura-gratis");
  if (materialFinding && (report.verdict === "mejor" || report.verdict === "buena")) out.push(`aviso de material con veredicto «${report.verdict}»`);

  // 7. La categoría cuadra con la evaluación.
  const mateInvolved = mateScores || report.findings.some((f) => f.kind === "mate-en-1");
  if ((report.category === "mate") !== mateInvolved) out.push(`categoría «${report.category}» y mate ${mateInvolved ? "en juego" : "ausente"}`);
  if (report.category === "correcta" && report.verdict !== "mejor") out.push(`categoría «correcta» con veredicto «${report.verdict}»`);

  if (position !== null) {
    checkRules(report, position, out);
    checkFindings(report, position, out);
    checkLines(report, position, out);
  }
  checkVerdict(report, out);
  checkMateTexts(report, out);

  // 8. Frases completas.
  if (!report.summary.endsWith(".")) out.push("la frase del veredicto no acaba en punto");
  if (report.why !== "" && !report.why.endsWith(".")) out.push("el «por qué» no acaba en punto");
  return out;
}

/**
 * 9. Lo que dice el informe es lo que dicen las reglas, sin pasar por el motor: los mates en
 * 1 que había, los que deja y las tablas que se producen con la jugada (issue #108).
 */
function checkRules(report: CoachReport, position: Position, out: string[]): void {
  if (position.moveFromUci(report.move.uci) === null) {
    out.push(`la jugada ${report.move.uci} no es legal`);
    return;
  }
  const opponent = report.color === "w" ? "b" : "w";
  const good = report.verdict === "mejor" || report.verdict === "buena";
  const mates = matesInOne(position);
  position.makeMove(position.moveFromUci(report.move.uci)!);
  const status = position.status();
  const replies = status.kind === "ongoing" ? matesInOne(position) : [];
  position.unmakeMove();

  if (status.kind === "checkmate") {
    if (report.verdict !== "mejor") out.push(`da mate con veredicto «${report.verdict}»`);
  } else if (mates.length > 0) {
    if (good) out.push(`había mate en 1 con veredicto «${report.verdict}»`);
    if (!report.findings.some((f) => f.kind === "mate-en-1")) out.push("había mate en 1 y ningún aviso lo dice");
  }
  if ((replies.length > 0) !== (report.after.mate?.winner === opponent && report.after.mate.moves === 1)) {
    out.push(`el rival ${replies.length > 0 ? "tiene" : "no tiene"} mate en 1 y el informe dice «${report.after.text}»`);
  }
  if (status.kind !== "ongoing" && status.kind !== "checkmate") {
    if (report.after.mate !== null || report.after.cp !== 0) out.push(`la partida acaba en tablas y la evaluación es «${report.after.text}»`);
    if (!/\btablas\b/.test(report.summary)) out.push("la partida acaba en tablas y la frase del veredicto no lo dice");
  }
}

/** 10. Los avisos describen el tablero: las piezas están donde dicen y la captura es legal. */
function checkFindings(report: CoachReport, position: Position, out: string[]): void {
  for (const finding of report.findings) {
    if (finding.kind === "mate-en-1") continue;
    const hanging = finding.kind === "pieza-colgando";
    const move = position.moveFromUci(report.move.uci);
    if (move === null) return;
    if (hanging) position.makeMove(move);
    const target = position.pieceAt(squareOf(finding.square));
    const owner = hanging === (report.color === "w") ? "w" : "b";
    if (target?.type !== finding.piece || target.color !== owner) out.push(`el aviso habla de una pieza que no está en ${finding.square}`);
    if (position.moveFromUci(finding.capture.uci) === null) out.push(`el aviso propone una captura ilegal (${finding.capture.uci})`);
    if (hanging) position.unmakeMove();
    // Si con la jugada recomendada el rival captura lo mismo (y no hay mate), eso no es lo que hace mala a la jugada hecha.
    const stayed = finding.square !== report.move.uci.slice(2, 4) && finding.square !== report.best.uci.slice(0, 2);
    const shared =
      report.lines.best[1] === finding.capture.uci &&
      report.before.mate?.winner !== report.color &&
      gainAfter(position, report.best.uci, finding.square) >= finding.gain;
    if (hanging && stayed && report.alternative !== null && shared) {
      out.push(`avisa de la pieza de ${finding.square} y con ${report.alternative.san} el rival también la captura`);
    }
    // La pieza que cuelga no puede ser la que la jugada hecha «pone a salvo».
    if (hanging && report.summary.startsWith(`${spanishSan(report.move.san)} pone a salvo`)) {
      out.push(`elogia que la jugada pone a salvo una pieza y avisa de otra colgando en ${finding.square}`);
    }
  }
}

/** 11. Las líneas empiezan por las jugadas de las que habla el informe, y la del panel, por la que enseña. */
function checkLines(report: CoachReport, position: Position, out: string[]): void {
  if (report.lines.played[0] !== report.move.uci) out.push("la línea de la jugada hecha no empieza por ella");
  if (report.lines.best[0] !== report.best.uci) out.push("la línea de la mejor no empieza por ella");
  if (report.alternative !== null && position.moveFromUci(report.alternative.uci) === null) out.push("la alternativa no es legal");
  // «X pone a salvo la dama de d1»: la respuesta del rival en la línea de X no la captura gratis.
  // Si quien mueve puede recuperar lo mismo, está defendida, aunque la línea intercale otra jugada.
  const saved = /(\S+) (?:también )?pone a salvo \S+ \S+ de ([a-h][1-8])/.exec(`${report.summary} ${report.why}`);
  if (saved !== null) {
    const line = [report.lines.best, report.lines.played].find((l) => {
      const move = l[0] === undefined ? null : position.moveFromUci(l[0]);
      return move !== null && spanishSan(position.moveToSan(move)) === saved[1];
    });
    const now = line?.[0]?.slice(0, 2) === saved[2] ? line?.[0]?.slice(2, 4) : saved[2];
    if (now !== undefined && line?.[1]?.slice(2, 4) === now && takenForFree(position, line[0]!, line[1])) {
      out.push(`dice que ${saved[1]!} pone a salvo la pieza de ${saved[2]!} y el rival la captura gratis`);
    }
  }
  const first = report.line.split(" ")[1];
  const expectedFirst = spanishSan((report.alternative ?? report.move).san);
  if (first !== expectedFirst) out.push(`la línea del panel empieza por ${first ?? "nada"} y no por ${expectedFirst}`);
}

const VERDICT_RANK: readonly CoachReport["verdict"][] = ["mejor", "buena", "imprecision", "error", "error-grave"];

/**
 * 12. El veredicto no es mejor que lo que dicen las dos evaluaciones del panel, ni peor sin un
 * motivo: solo un aviso o un mate pueden subirlo hasta «Imprecisión».
 */
function checkVerdict(report: CoachReport, out: string[]): void {
  if (report.before.mate !== null || report.best.uci === report.move.uci) return;
  const sign = report.color === "w" ? 1 : -1;
  const drop = expectedPoints(report.before.cp * sign) - expectedPoints(report.after.cp * sign);
  const byEvaluation = report.loss <= EQUIVALENT_CP ? "mejor" : verdictForDrop(drop);
  const raised = report.findings.length > 0 || report.after.mate !== null;
  const rank = VERDICT_RANK.indexOf(report.verdict);
  const expectedRank = VERDICT_RANK.indexOf(byEvaluation);
  if (rank < expectedRank || (rank > expectedRank && !(raised && report.verdict === "imprecision"))) {
    out.push(`veredicto «${report.verdict}» y las evaluaciones dan «${byEvaluation}»`);
  }
}

/** 13. Las distancias de mate que compara el texto van en el sentido que dice, y un mate escrito acaba en mate. */
function checkMateTexts(report: CoachReport, out: string[]): void {
  const { before, after, summary, why } = report;
  const slower = after.mate !== null && before.mate !== null && after.mate.moves >= before.mate.moves;
  if (/\btardaba más\b|\bretrasaba el mate\b/.test(`${summary} ${why}`) && !(before.mate !== null && after.mate !== null && before.mate.moves > after.mate.moves)) {
    out.push(`dice que el mate tardaba más: ${before.text} y ${after.text}`);
  }
  if (summary.includes("pero más lento") && !slower) out.push(`dice que el mate es más lento: ${before.text} y ${after.text}`);
  if (summary.includes("igual de rápido") && slower) out.push(`dice que el mate es igual de rápido: ${before.text} y ${after.text}`);
  if (/ mate en \d+: /.test(why) && !why.endsWith("#.")) out.push("escribe la línea del mate y no acaba en mate");
}

/** Lo que gana el rival capturando en `square` después de `uci`. Deja `position` como estaba. */
function gainAfter(position: Position, uci: string, square: string): number {
  position.makeMove(position.moveFromUci(uci)!);
  const gain = exchangeGain(position, squareOf(square));
  position.unmakeMove();
  return gain;
}

/** Si tras `uci` la captura `capture` del rival gana material: quien movió no recupera lo mismo. */
function takenForFree(position: Position, uci: string, capture: string): boolean {
  position.makeMove(position.moveFromUci(uci)!);
  const move = position.moveFromUci(capture);
  const free = move !== null && moveBalance(position, move) > 0;
  position.unmakeMove();
  return free;
}

/** Jugadas de quien mueve que dan mate, por las reglas. Deja `position` como estaba. */
function matesInOne(position: Position): string[] {
  const mates: string[] = [];
  for (const uci of position.legalMoves().map(moveToUci)) {
    position.makeMove(position.moveFromUci(uci)!);
    if (position.status().kind === "checkmate") mates.push(uci);
    position.unmakeMove();
  }
  return mates;
}

/** «e4» → casilla 0x88. */
const squareOf = (name: string): number => name.charCodeAt(0) - 97 + 16 * (Number(name[1]) - 1);

/** ¿Deja la jugada `uci` al rival ahogado? Deja `position` como estaba. */
function stalemates(position: Position, uci: string): boolean {
  const move = position.moveFromUci(uci);
  if (move === null) return false;
  position.makeMove(move);
  const result = position.status().kind === "stalemate";
  position.unmakeMove();
  return result;
}

/** Medias jugadas legales seguidas al principio de `line`. Deja `position` como estaba. */
function legalPlies(position: Position, line: readonly string[]): number {
  let played = 0;
  try {
    for (const uci of line) {
      const move = position.moveFromUci(uci);
      if (move === null) break;
      position.makeMove(move);
      played++;
    }
  } finally {
    for (let i = 0; i < played; i++) position.unmakeMove();
  }
  return played;
}

/** La posición de antes de la jugada; `null` (y lo anota en `out`) si la FEN o una jugada no son válidas. */
function replay(game: CoachGame, out: string[]): Position | null {
  let position: Position;
  try {
    position = Position.fromFen(game.fen);
  } catch (error) {
    out.push(`FEN no válida: ${(error as Error).message}`);
    return null;
  }
  for (const uci of game.moves ?? []) {
    const move = position.moveFromUci(uci);
    if (move === null) {
      out.push(`partida ilegal en ${uci}`);
      return null;
    }
    position.makeMove(move);
  }
  return position;
}

/** Piezas que se capturan en alguna de las dos líneas del informe, desde `position`. Anota en `out` las líneas ilegales. */
function capturedTypes(report: CoachReport, position: Position, out: string[]): Set<PieceType> {
  const types = new Set<PieceType>();
  for (const line of [report.lines.best, report.lines.played]) {
    if (line.some((uci) => typeof uci !== "string")) out.push("línea con jugadas que no son texto");
    for (const capture of lineCaptures(position, line)) if (capture.type !== null) types.add(capture.type);
  }
  return types;
}
