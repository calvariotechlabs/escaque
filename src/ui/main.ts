// Pantallas de Escaque: ajustes de la partida y partida (a dos jugadores en el
// mismo dispositivo o contra la máquina, Alfil Beta en un Worker).
// Traduce clics, arrastres y teclas a llamadas de `Interaction` y pinta el
// resultado con `BoardView`. Todo el texto se escribe con textContent o
// atributos, nunca como HTML. La carga el navegador como módulo ES nativo.
import { START_FEN, parsePgn } from "../core/index.js";
import { attachBoardInput } from "./board-input.js";
import { createBoard } from "./board.js";
import { Game } from "./game.js";
import { Interaction, type Outcome } from "./interaction.js";
import { minPly, normalizePly, redoTarget, requestMachineMove, undoTarget } from "./machine.js";
import {
  ENGINE_NAME,
  machineMoveAnnouncement,
  moveAnnouncement,
  newGameWarning,
  resultMessage,
  sanToSpanish,
  statusMessage,
  illegalMoveMessage,
  selectedMessage,
} from "./notation.js";
import { applyStyle, isStyle, loadStyle, saveStyle, shownStyle, STYLE_NAME, THEME_COLOR, type Style } from "./estilos.js";
import { createPromotionDialog } from "./promotion.js";
import { celebrate, prefersReducedMotion } from "./brand.js";
import { captureSummary } from "./captures.js";
import { gameDescription, resultView, statusView, shouldCelebrate, type ResultKind } from "./identity.js";
import { browserStore, createAutosave, loadFromStorage } from "./save.js";
import {
  choiceOf,
  DEFAULT_CHOICE,
  parseChoice,
  resolveSetup,
  TWO_PLAYERS,
  type GameSetup,
  type SetupChoice,
} from "./settings.js";
import type { CoachReport, SquareMark } from "../coach/index.js";
import type { Arrow } from "./arrows.js";
import {
  NO_HINTS,
  HINTS_TOTAL,
  hintMarks,
  hintsView,
  reportView,
  reviewJob,
  reviewKey,
  reviewPosition,
  reviewViewText,
  withCoachMarks,
} from "./coach.js";
import type { HintsAvailability, HintsState, ReportView, ReviewJob } from "./coach.js";
import type { Mark } from "./board.js";
import { historyUci } from "./machine.js";
import { createCoachPanel } from "./coach-panel.js";
import { createReviewScreen } from "./review-screen.js";
import { exportGame, fileTooLarge, gameFromPgn, importIntro, loadError, PGN_TEXT } from "./pgn.js";
import { createEngineClient, EngineCancelledError } from "../worker/client.js";
import { createCoachClient } from "../worker/coach-client.js";
import { startPwa } from "../pwa/pwa.js";
import { checkLessonMove, LESSONS } from "../lessons/index.js";
import { createLessonsScreen } from "./lessons-screen.js";
import { showBeginnerNotice } from "./lessons-progress.js";
import { LESSONS_TITLE } from "./lessons-text.js";
import { parseRoute, type Route } from "./routes.js";
import { createCapturesView } from "./captures-view.js";

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta el elemento #${id}`);
  return el as T;
}

const settingsScreen = byId<HTMLElement>("pantalla-ajustes");
const gameScreen = byId<HTMLElement>("pantalla-partida");
const reviewScreenRoot = byId<HTMLElement>("pantalla-repaso");
const reviewButton = byId<HTMLButtonElement>("repasar");
const settingsForm = byId<HTMLFormElement>("ajustes");
const linkPlay = byId<HTMLAnchorElement>("enlace-jugar");
const linkLessons = byId<HTMLAnchorElement>("enlace-lecciones");
const aboutLinks = [byId<HTMLAnchorElement>("enlace-acerca"), byId<HTMLAnchorElement>("pie-acerca")];
const aboutScreen = byId<HTMLElement>("pantalla-acerca");
const resultBox = byId<HTMLElement>("resultado");
const resultTitle = byId<HTMLElement>("resultado-titulo");
const resultKicker = byId<HTMLElement>("resultado-antetitulo");
const resultConfetti = byId<HTMLElement>("resultado-confeti");
const resultText = byId<HTMLElement>("resultado-texto");
const rematchButton = byId<HTMLButtonElement>("revancha");
const statusBox = byId<HTMLParagraphElement>("estado");
const statusText = byId<HTMLElement>("estado-texto");
const statusExtra = byId<HTMLSpanElement>("estado-extra");
const statusNotice = byId<HTMLSpanElement>("estado-aviso");
const statusCause = byId<HTMLSpanElement>("estado-causa");
const newGameButton = byId<HTMLButtonElement>("nueva");
const rotateButton = byId<HTMLButtonElement>("girar");
const undoButton = byId<HTMLButtonElement>("deshacer");
const redoButton = byId<HTMLButtonElement>("rehacer");
const moreButton = byId<HTMLButtonElement>("mas");
const moreMenu = byId<HTMLElement>("mas-opciones");
const moreText = byId<HTMLElement>("mas-partida");
const moreHintButton = byId<HTMLButtonElement>("mas-pista");
const confirmDialog = byId<HTMLDialogElement>("confirmar-nueva");
const confirmText = byId<HTMLParagraphElement>("texto-confirmar");
const keepPlayingButton = byId<HTMLButtonElement>("seguir-jugando");
const startButton = byId<HTMLButtonElement>("empezar");
const moveList = byId<HTMLOListElement>("lista-jugadas");
const noMoves = byId<HTMLElement>("sin-jugadas");
const announcer = byId<HTMLParagraphElement>("anuncio");
const promotionDialog = byId<HTMLDialogElement>("coronacion");
const exportPgnButton = byId<HTMLButtonElement>("exportar-pgn");
const loadPgnButton = byId<HTMLButtonElement>("cargar-pgn");
const exportNotice = byId<HTMLParagraphElement>("pgn-aviso");
const exportFile = byId<HTMLElement>("pgn-aviso-archivo");
const pgnDialog = byId<HTMLDialogElement>("dialogo-pgn");
const pgnField = byId<HTMLTextAreaElement>("pgn-campo");
const pgnChoose = byId<HTMLButtonElement>("pgn-elegir");
const pgnFile = byId<HTMLInputElement>("pgn-archivo");
const pgnFileName = byId<HTMLParagraphElement>("pgn-archivo-nombre");
const pgnError = byId<HTMLParagraphElement>("pgn-error");
const pgnErrorText = byId<HTMLSpanElement>("pgn-error-texto");
const pgnCancel = byId<HTMLButtonElement>("pgn-cancelar");
const pgnLoad = byId<HTMLButtonElement>("pgn-cargar");
/** Partida cargada de un PGN que se está repasando; `null` si se repasa la partida en curso. */
let imported: { readonly game: Game; readonly intro: string } | null = null;
/** Posición en la que se exportó la partida: el aviso se quita cuando cambia. */
let exportedFen: string | null = null;
/** Cuenta las lecturas de archivo: solo la última escribe en el campo. */
let pgnFileToken = 0;
const promotionOptions = byId<HTMLDivElement>("opciones-coronacion");
const view = createBoard(byId("tablero"));
const promotion = createPromotionDialog(promotionDialog, promotionOptions);
const lessonsScreen = createLessonsScreen({
  lessons: LESSONS,
  check: checkLessonMove,
  store: browserStore(),
  promotion,
});
// La partida en curso se guarda en el dispositivo y se recupera al abrir o al actualizar la app.
const store = browserStore();

// Estilo elegido, recordado en el dispositivo. Sin elegir manda el modo claro u oscuro del dispositivo. Solo cambia colores.
{
  const picker = byId<HTMLFieldSetElement>("selector-estilo");
  const name = byId<HTMLElement>("estilo-nombre");
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  let chosen: Style | null = loadStyle(store);
  const sync = (): void => {
    applyStyle(document.documentElement, chosen);
    const shown = shownStyle(chosen, dark.matches);
    name.textContent = STYLE_NAME[shown];
    for (const input of picker.querySelectorAll<HTMLInputElement>('input[name="estilo"]')) input.checked = input.value === shown;
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = THEME_COLOR[shown];
  };
  sync();
  dark.addEventListener("change", sync);
  picker.addEventListener("change", (event) => {
    const value = (event.target as HTMLInputElement).value;
    if (!isStyle(value)) return;
    chosen = value;
    saveStyle(store, value);
    sync();
  });
}
const recovered = loadFromStorage(store);
const autosave = createAutosave(store);

// «¿Primera vez?» en el inicio: solo a quien no tiene progreso de lecciones.
const beginnerLink = byId<HTMLElement>("aviso-novato");
const settingsTitle = byId<HTMLElement>("titulo-ajustes");

function syncBeginnerLink(): void {
  beginnerLink.hidden = !showBeginnerNotice(lessonsScreen.progress());
}

let setup: GameSetup = recovered?.setup ?? TWO_PLAYERS;
let game = recovered?.game ?? new Game();
let ui = newInteraction(game, setup);
if (recovered !== null) ui.orientation = recovered.orientation;

// La máquina: un Worker propio, creado la primera vez que hace falta.
let engine: ReturnType<typeof createEngineClient> | null = null;
/** Cada petición lleva su número; la respuesta de una que ya no vale se ignora. */
let generation = 0;
let thinking = false;
/** «Está pensando» solo se muestra si tarda más de esto, para no parpadear con las jugadas rápidas. */
const THINKING_DELAY_MS = 300;
let thinkingVisible = false;
let thinkingTimer: ReturnType<typeof setTimeout> | null = null;
let machineFailed = false;
/** Aviso de la última jugada no válida (issue #75): vale para esa partida y esa posición, y se quita con la siguiente acción. */
let illegalNotice: { readonly text: string; readonly game: Game; readonly ply: number } | null = null;

// El coach: revisa en su propio Worker la última jugada de la persona (o la última, en partida a dos).
let coachClient: ReturnType<typeof createCoachClient> | null = null;
const coachCache = new Map<string, CoachReport>();
/** Lo que enseña el panel ahora: la clave de la jugada revisada, `""` si no hay jugadas o `null` si hay que repintar. */
let coachKey: string | null = null;
let coachToken = 0;
let coachMarks: readonly SquareMark[] = [];
/** Posición en la que se pidieron las marcas de «Ver en el tablero»: si cambia, se quitan. */
let coachMarksFen = "";
const coachPanel = createCoachPanel(
  (marks) => {
    coachMarks = marks;
    coachMarksFen = game.fen;
    applyMarks();
  },
  { onBest: (active) => (active ? openPeek() : closePeek()), onHint: () => requestHint(), onHintsOpen: (open) => (open ? openHints() : closeHints()) },
);

// --- Coach mejorado (CAL-394): la posición de antes con flechas y las pistas ----------------

/** Informe que enseña ahora el panel del coach, con su jugada. */
let shownReport: { readonly view: ReportView; readonly job: ReviewJob } | null = null;

/** Vista de la posición de antes de la jugada revisada, con la mejor jugada y la tuya en flechas. `null`: la partida. */
let peek: {
  readonly fen: string;
  readonly marks: ReadonlyMap<string, readonly Mark[]>;
  readonly arrows: readonly Arrow[];
  readonly grid: string;
  /** Posición de la partida al abrirla: si cambia, la vista se cierra sola. */
  readonly gameFen: string;
} | null = null;

const peekBanner = byId<HTMLElement>("vista-revision");

// --- Qué enseña el sitio del coach: el coach, la mejor jugada, las pistas o «Más opciones» ---

let moreOpen = false;
let hintsOpen = false;

function syncPanel(): void {
  gameScreen.dataset["panel"] = moreOpen ? "mas" : hintsOpen ? "pistas" : peek !== null ? "mejor" : "coach";
  moreMenu.hidden = !moreOpen;
  moreButton.setAttribute("aria-expanded", String(moreOpen));
}

function setMore(open: boolean): void {
  if (open === moreOpen) return;
  moreOpen = open;
  if (open) {
    closePeek();
    hintsOpen = false;
    moreText.textContent = gameDescription(setup);
  } else hideExportNotice();
  syncPanel();
  renderCoach(); // con el menú encima no se gasta CPU en revisar; al cerrarlo se retoma
}

function openHints(): void {
  if (hintsAvailability() !== "available") return;
  moreOpen = false;
  closePeek();
  hintsOpen = true;
  syncPanel();
  renderCoach();
  if (hints.shown === 0) requestHint();
  byId<HTMLButtonElement>("coach-pistas-boton").focus();
}

function closeHints(): void {
  hintsOpen = false;
  syncPanel();
  byId<HTMLButtonElement>("coach-pista").focus();
}

function openPeek(): void {
  if (shownReport === null || shownReport.view.bestArrow === null || shownReport.view.best === null) return;
  const { view: report, job } = shownReport;
  const before = reviewPosition(job);
  const marks = new Map<string, Mark[]>();
  if (before.lastMove !== null) {
    marks.set(before.lastMove.from, ["last-move-from"]);
    marks.set(before.lastMove.to, ["last-move-to"]);
  }
  const text = reviewViewText(job.label);
  peek = {
    fen: before.fen,
    marks,
    arrows: [
      { ...report.bestArrow!, kind: "mejor" },
      { ...report.playedArrow, kind: "tuya" },
    ],
    grid: text.grid,
    gameFen: game.fen,
  };
  peekBanner.textContent = text.title;
  peekBanner.hidden = false;
  syncPanel();
  announce(`${text.title}. Mejor jugada: ${report.best!}.`);
  paintBoard();
}

/** Vuelve a la partida. `silent`: sin anuncio (la partida ha cambiado y ya se anuncia lo que ha pasado). */
function closePeek(silent = false): void {
  if (peek === null) return;
  peek = null;
  peekBanner.hidden = true;
  coachPanel.setBestActive(false);
  syncPanel();
  if (!silent) announce("De vuelta a la partida.");
  paintBoard();
}

// Escape cierra lo que haya abierto sobre el coach.
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || gameScreen.hidden || document.querySelector("dialog[open]") !== null) return;
  if (moreOpen) {
    const inside = moreMenu.contains(document.activeElement);
    setMore(false);
    if (inside) moreButton.focus();
  } else if (peek !== null) closePeek();
  else return;
  event.preventDefault();
});

/** Pistas para la posición de la partida en pantalla; se reinician al cambiar la posición. */
let hints: HintsState = NO_HINTS;
let hintsFen = "";
let hintsGame: Game | null = null;
let hintToken = 0;
let hintClient: ReturnType<typeof createCoachClient> | null = null;

function hintsAvailability(): HintsAvailability {
  if (game.isOver) return "hidden";
  if (setup.mode === "maquina" && (game.turn !== setup.player || thinking)) {
    // «Está pensando» solo si piensa o va a pensar; si no puede (falló o se mira una jugada pasada), nada.
    return thinking || (!machineFailed && !game.canRedo) ? "waiting" : "hidden";
  }
  return "available";
}

function renderHints(): void {
  if (hintsFen !== game.fen || hintsGame !== game) {
    hintsFen = game.fen;
    hintsGame = game;
    hints = NO_HINTS;
    hintToken++;
    hintClient?.cancel();
    if (hintsOpen) {
      // La pista era de otra posición. El foco no se queda en un botón que desaparece.
      const inside = byId<HTMLElement>("coach-pistas").contains(document.activeElement);
      hintsOpen = false;
      syncPanel();
      if (inside) focusBoard();
    }
  }
  const availability = hintsAvailability();
  coachPanel.setHints(hintsView(hints, availability));
  moreHintButton.disabled = availability !== "available";
}

function requestHint(): void {
  if (hintsAvailability() !== "available" || hints.pending || hints.shown >= HINTS_TOTAL) return;
  closePeek();
  if (hints.hint !== null) {
    hints = { ...hints, shown: hints.shown + 1 };
    renderHints();
    applyMarks();
    return;
  }
  hints = { ...hints, pending: true, failed: false };
  renderHints();
  const token = ++hintToken;
  hintClient ??= createCoachClient();
  hintClient.hint({ fen: game.startFen, moves: historyUci(game) }).then(
    (hint) => {
      if (token !== hintToken) return;
      hints = { shown: 1, hint, pending: false, failed: false };
      renderHints();
      applyMarks();
    },
    (error: unknown) => {
      if (token !== hintToken || error instanceof EngineCancelledError) return;
      hints = { ...NO_HINTS, failed: true };
      renderHints();
    },
  );
}

// Repaso de la partida terminada: su propia pantalla, con los informes del coach compartidos.
const review = createReviewScreen({
  cache: coachCache,
  onBack: () => {
    const fromPgn = imported !== null;
    imported = null;
    showScreen("partida");
    (fromPgn ? loadPgnButton : reviewButton).focus();
  },
  onRematch: () => startGame(setup.mode === "maquina" ? { ...setup } : setup),
  onNewGame: () => openSettings(),
});

/** Deja de revisar en el coach de la partida (otra pantalla a la vista). */
function stopCoach(): void {
  closePeek(true);
  coachToken++;
  coachKey = null;
  coachClient?.cancel();
}

function applyMarks(): void {
  if (peek !== null) {
    view.setMarks(peek.marks);
    view.setArrows(peek.arrows);
    return;
  }
  const hint = hintMarks(hints);
  view.setMarks(withCoachMarks(withCoachMarks(ui.marks(), coachMarks), hint.marks));
  view.setArrows(hint.arrow === null ? [] : [{ ...hint.arrow, kind: "mejor" }]);
}

/** Pinta en el tablero la partida o, si está abierta, la vista de la posición de antes. */
function paintBoard(): void {
  if (peek !== null) {
    view.withoutAnimation(() => view.setPosition(peek!.fen));
    view.setGridLabel(peek.grid);
  } else {
    if (game === drawnGame && view.element.dataset["vista"] !== "revision") view.setPosition(game.fen);
    else view.withoutAnimation(() => view.setPosition(game.fen));
    view.setGridLabel(null);
    drawnGame = game;
  }
  view.element.dataset["vista"] = peek === null ? "partida" : "revision";
  applyMarks();
  syncTabIndex();
}

function newInteraction(forGame: Game, forSetup: GameSetup): Interaction {
  const interaction = new Interaction(forGame);
  interaction.player = forSetup.mode === "maquina" ? forSetup.player : null;
  return interaction;
}

// --- Pintar ------------------------------------------------------------------

/** Partida que hay pintada: con una partida nueva (o recuperada) el tablero cambia de golpe, sin animar. */
let drawnGame: Game | null = null;

function render(): void {
  view.setOrientation(ui.orientation);
  // La vista de la posición de antes se cierra sola si la partida cambia (jugada de la máquina, deshacer…).
  if (peek !== null && (peek.gameFen !== game.fen || game !== drawnGame)) closePeek(true);
  else paintBoard();
  captures.render(game.history, ui.orientation);
  renderStatus(); // antes que el coach: el resultado lo tapa, y con él oculto no se revisa
  renderCoach();
  renderHints();
  applyMarks();
  syncTabIndex();
  renderMoveList();
  const undoPossible = setup.mode === "maquina" ? undoTarget(game, setup.player) !== null : game.ply > 0;
  const redoPossible = setup.mode === "maquina" ? redoTarget(game, setup.player) !== null : game.canRedo;
  undoButton.disabled = thinking || !undoPossible;
  redoButton.disabled = thinking || !redoPossible;
  autosave(game, ui.orientation, setup);
  if (exportedFen !== null && exportedFen !== game.fen) hideExportNotice();
  maybeThink();
}

const coachRoot = byId<HTMLElement>("coach");

const captures = createCapturesView(byId<HTMLElement>("capturas-contenido"));

function renderCoach(): void {
  if (coachMarks.length > 0 && coachMarksFen !== game.fen) coachPanel.clearMarks();
  // Con el panel oculto (otra pantalla, «Más opciones», resultado) no se gasta CPU en revisar; al volver a verse se repinta.
  if (coachRoot.getClientRects().length === 0) {
    coachKey = null;
    coachToken++;
    coachClient?.cancel();
    return;
  }
  const job = reviewJob(game, setup.mode === "maquina" ? setup.player : null);
  const key = job === null ? "" : reviewKey(job);
  // El panel ya enseña esta jugada: no se repinta (ni se pierden los avisos abiertos ni se repite el veredicto).
  if (key === coachKey) return;
  coachKey = key;
  shownReport = null;
  const token = ++coachToken;
  coachClient?.cancel();
  if (job === null) {
    coachPanel.showEmpty();
    return;
  }
  /** Un fallo no deja la partida sin pintar y se reintenta en el próximo repintado. */
  const fail = (): void => {
    coachKey = null;
    coachPanel.showFailed(job.label);
  };
  try {
    const cached = coachCache.get(key);
    if (cached !== undefined) {
      showCoachReport(cached, job);
      return;
    }
    coachPanel.showReviewing(job.label);
    coachClient ??= createCoachClient();
    coachClient.analyze(job).then(
      (report) => {
        if (token !== coachToken) return;
        try {
          if (coachCache.size >= 300) coachCache.clear();
          coachCache.set(key, report);
          showCoachReport(report, job);
        } catch {
          fail();
        }
      },
      (error: unknown) => {
        if (token !== coachToken || error instanceof EngineCancelledError) return;
        fail();
      },
    );
  } catch {
    fail();
  }
}

function showCoachReport(report: CoachReport, job: ReviewJob): void {
  const shown = reportView(report, job.label);
  shownReport = { view: shown, job };
  coachPanel.showReport(shown);
}

/** Tabindex itinerante: solo la casilla con el foco entra en el orden de tabulación. */
function syncTabIndex(): void {
  for (const cell of view.element.querySelectorAll<HTMLElement>("[data-square]")) {
    cell.tabIndex = cell.dataset["square"] === ui.focus ? 0 : -1;
  }
}

/** Resultado a la vista en el último pintado: `undefined` hasta el primero (así no se celebra al abrir una partida terminada). */
let shownResult: ResultKind | null | undefined;
/** Partida cuya victoria ya se celebró (o que se abrió ya ganada): no se celebra dos veces. */
let celebratedGame: Game | null = null;

function renderStatus(): void {
  const result = setup.mode === "maquina" ? resultView(game.status, setup.player) : null;
  const player = setup.mode === "maquina" ? setup.player : null;
  const last = game.history[game.ply - 1];
  const parts = statusView({
    status: game.status,
    turn: game.turn,
    inCheck: game.inCheck,
    player,
    thinking,
    slow: thinkingVisible,
    machineSan: player !== null && last !== undefined && last.color !== player ? sanToSpanish(last.san) : null,
    lead: captureSummary(game.history).lead,
  });
  statusText.textContent = parts.title;
  const san = document.createElement("b");
  san.textContent = parts.san;
  const rest = document.createElement("span");
  rest.className = "estado__resto";
  // En pantallas estrechas solo se ve lo primero; el punto final se queda siempre.
  rest.textContent = parts.rest.replace(/\.$/, "");
  statusCause.replaceChildren(parts.before, san, rest, parts.rest.endsWith(".") ? "." : "");
  // Con la máquina, y al avisar de una jugada no válida, los anuncios los da `#anuncio`: así no se leen dos veces.
  const notice = illegalNotice !== null && illegalNotice.game === game && illegalNotice.ply === game.ply ? illegalNotice.text : "";
  if (setup.mode === "maquina" || notice !== "") statusBox.setAttribute("aria-live", "off");
  else statusBox.removeAttribute("aria-live");
  const selected = notice === "" && ui.pendingPromotion === null && !machineFailed ? selectedText() : "";
  if (ui.pendingPromotion !== null) statusExtra.textContent = "Elige la pieza para coronar.";
  else if (machineFailed) statusExtra.textContent = `${ENGINE_NAME} no ha podido elegir jugada. Prueba con «Deshacer» o empieza otra partida.`;
  else statusExtra.textContent = "";
  // Lo que se ve aquí de una jugada no válida o de la pieza elegida ya lo dicen el anuncio y la casilla: va con aria-hidden.
  if (notice !== "") statusText.textContent = "Esa no vale.";
  const split = selected.indexOf(". ") + 1;
  const targets = document.createElement("span");
  targets.className = "estado__destinos";
  targets.textContent = selected.slice(split);
  if (notice !== "") statusNotice.textContent = notice;
  else statusNotice.replaceChildren(selected.slice(0, split), targets);
  statusNotice.hidden = statusNotice.textContent === "";
  statusCause.hidden = statusExtra.textContent !== "" || !statusNotice.hidden;
  statusBox.classList.toggle("estado--largo", statusExtra.textContent !== "" || notice !== "");
  statusBox.classList.toggle("estado--dos", player === null && parts.title.startsWith("Juegan"));
  statusBox.classList.toggle("estado--piensa", parts.tone === "piensa");
  // Al terminar contra la máquina, el resultado ocupa el lugar del estado.
  statusBox.hidden = result !== null;
  resultBox.hidden = result === null;
  const kind = result?.kind ?? null;
  if (result !== null) {
    resultTitle.textContent = result.title;
    resultText.textContent = result.text;
    resultKicker.textContent = result.kicker;
  }
  if (shouldCelebrate(shownResult, kind, celebratedGame === game)) celebrate(resultConfetti, prefersReducedMotion());
  if (kind === "gana") celebratedGame = game;
  shownResult = kind;
}

/** «Alfil de c4 elegido. Puedes llevarlo a 7 casillas.» */
function selectedText(): string {
  if (ui.selected === null) return "";
  const piece = game.pieceAt(ui.selected);
  return piece === null ? "" : selectedMessage(piece.type, ui.selected, game.targets(ui.selected).length);
}

function moveButton(entry: { readonly san: string; readonly ply: number }, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "jugada";
  const text = document.createElement("span");
  text.textContent = entry.san;
  button.append(text);
  button.dataset["ply"] = String(entry.ply);
  button.setAttribute("aria-label", `${label}: ${entry.san}`);
  if (entry.ply === game.ply) button.setAttribute("aria-current", "true");
  return button;
}

function renderMoveList(): void {
  const rows = game.moveList();
  noMoves.hidden = rows.length > 0;
  moveList.hidden = rows.length === 0; // sin «lista vacía» para los lectores de pantalla
  const items = rows.map((row) => {
    const item = document.createElement("li");
    const number = document.createElement("span");
    number.className = "jugadas__n";
    number.textContent = String(row.number);
    item.append(number);
    if (row.white !== null) item.append(moveButton(row.white, `${row.number}, blancas`));
    else {
      // Partida que empieza con las negras: hueco en la columna de las blancas.
      const gap = document.createElement("span");
      gap.setAttribute("aria-hidden", "true");
      gap.textContent = "…";
      item.append(gap);
    }
    if (row.black !== null) item.append(moveButton(row.black, `${row.number}, negras`));
    return item;
  });
  moveList.replaceChildren(...items);
  // La jugada a la vista dentro de la lista, sin mover la página.
  const box = moveList.parentElement!;
  const current = moveList.querySelector<HTMLElement>('[aria-current="true"]');
  if (current === null || box.scrollHeight <= box.clientHeight) return;
  const top = current.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (top + current.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + current.offsetHeight - box.clientHeight;
}

function focusBoard(): void {
  view.squareElement(ui.focus).focus({ preventScroll: true });
}

function announce(text: string): void {
  announcer.textContent = text;
}

// --- La máquina ----------------------------------------------------------------

/** Añade al anuncio cómo ha acabado la partida, si contra la máquina ya ha acabado. */
function withResult(text: string): string {
  const result = setup.mode === "maquina" ? resultMessage(game.status, setup.player) : null;
  return result === null ? text : `${text} ${result.title} ${result.text}`;
}

function finishThinking(): void {
  thinking = false;
  thinkingVisible = false;
  if (thinkingTimer !== null) clearTimeout(thinkingTimer);
  thinkingTimer = null;
}

/** Descarta lo que la máquina esté pensando: su respuesta, si llega, se ignora. */
function stopThinking(): void {
  generation++;
  finishThinking();
  engine?.cancel();
}

/** Si le toca a la máquina y no está ya pensando, le pide su jugada. */
function maybeThink(): void {
  if (setup.mode !== "maquina" || thinking || machineFailed || game.isOver || game.canRedo || game.turn === setup.player) return;
  const token = ++generation;
  const { level } = setup;
  thinking = true;
  engine ??= createEngineClient();
  thinkingTimer = setTimeout(() => {
    if (token !== generation) return;
    thinkingVisible = true;
    renderStatus();
    announce(`${ENGINE_NAME} está pensando.`);
  }, THINKING_DELAY_MS);
  requestMachineMove(engine, game, level).then(
    (move) => {
      if (token !== generation) return;
      finishThinking();
      const record = move === null ? null : game.play(move.from, move.to, move.promotion);
      if (record === null) {
        machineFailed = !game.isOver;
        render();
        return;
      }
      announce(withResult(machineMoveAnnouncement(record.san, statusMessage(game.status, game.turn, game.inCheck))));
      render();
    },
    () => {
      if (token !== generation) return;
      finishThinking();
      machineFailed = true;
      announce(`${ENGINE_NAME} no ha podido elegir jugada.`);
      render();
    },
  );
}

// --- Resultados --------------------------------------------------------------

function handle(outcome: Outcome): void {
  if (outcome.kind !== "focus" && outcome.kind !== "none") {
    illegalNotice =
      outcome.kind === "illegal" ? { text: illegalMoveMessage(outcome.reason, outcome.piece, outcome.to), game, ply: game.ply } : null;
  }
  switch (outcome.kind) {
    case "focus":
      // Solo se mueve el foco: no hace falta repintar nada más.
      syncTabIndex();
      return;
    case "moved":
      ui.focus = outcome.record.to;
      announce(withResult(moveAnnouncement(outcome.record)));
      break;
    case "undone":
      announce(`Jugada deshecha: ${sanToSpanish(outcome.record.san)}.`);
      break;
    case "redone":
      announce(moveAnnouncement(outcome.record));
      break;
    case "jumped": {
      const last = game.history[game.ply - 1];
      announce(last === undefined ? "Posición inicial." : `Posición tras ${sanToSpanish(last.san)}.`);
      break;
    }
    case "promotion":
      render();
      openPromotion();
      return;
    case "illegal": {
      // El aviso del estado no se lee (aria-hidden): lo anuncia la región de anuncios, en los dos modos.
      // Si es el mismo texto que ya había, cambia un espacio al final para que se vuelva a leer.
      const text = illegalNotice!.text;
      announce(announcer.textContent === text ? `${text}\u00a0` : text);
      break;
    }
    default:
      break;
  }
  render();
}

// --- Coronación ----------------------------------------------------------------

function openPromotion(): void {
  promotion.open(game.turn, {
    choose: (piece) => closePromotion(() => ui.choosePromotion(piece)),
    cancel: () => closePromotion(() => ui.cancel()),
  });
}

function closePromotion(action: () => Outcome): void {
  const origin = ui.pendingPromotion?.from;
  const outcome = action();
  promotion.close();
  if (outcome.kind === "deselected" && origin !== undefined) ui.focus = origin;
  handle(outcome);
  focusBoard();
}

// --- Tablero: clic, arrastre y teclado -----------------------------------------

attachBoardInput({
  view,
  interaction: () => ui,
  handle,
  render,
  focusBoard,
  syncTabIndex,
  promotionOpen: () => promotion.isOpen,
  // Viendo la posición de antes de la jugada revisada no se mueve (CAL-394).
  enabled: () => peek === null,
});

// --- Lista de jugadas y botones -------------------------------------------------

moveList.addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("[data-ply]");
  if (button === null) return;
  jumpTo(Number(button.dataset["ply"]));
  moveList.querySelector<HTMLButtonElement>(`[data-ply="${game.ply}"]`)?.focus();
});

/** Salta a una jugada de la lista. Contra la máquina no se queda el tablero en un turno suyo ni antes de tu primera jugada. */
function jumpTo(ply: number): void {
  if (setup.mode === "maquina") {
    machineFailed = false;
    stopThinking();
    handle(ui.goTo(Math.max(ply, minPly(game, setup.player))));
    normalizePly(game, setup.player);
    render();
    return;
  }
  handle(ui.goTo(ply));
}

/** Empieza una partida con estos ajustes (el azar ya está decidido). */
function startGame(next: GameSetup): void {
  stopThinking();
  hideExportNotice(); // el aviso era de la partida anterior
  moreOpen = false;
  hintsOpen = false;
  syncPanel();
  machineFailed = false;
  setup = next;
  game = new Game();
  ui = newInteraction(game, setup);
  if (setup.mode === "maquina") {
    ui.orientation = setup.player;
    ui.focusKing(setup.player);
  }
  announce(setup.mode === "maquina" && setup.player === "b" ? `Nueva partida. Juegas con las negras.` : "Nueva partida.");
  showScreen("partida"); // pinta la partida al enseñarla
  if (setup.mode === "maquina") focusBoard();
}

// --- Ajustes -------------------------------------------------------------------

/** Pantalla de jugar que toca enseñar cuando la ruta es «jugar»: la de ajustes o la de la partida. */
let playScreen: "ajustes" | "partida" | "repaso" = "ajustes";
let route: Route = parseRoute(location.hash);
/** ¿Se están enseñando las lecciones? Así se sabe cuándo se vuelve de ellas. */
let onLessons = false;
const BASE_TITLE = document.title;
const ABOUT_TITLE = "Acerca de";

function showScreen(screen: "ajustes" | "partida" | "repaso"): void {
  playScreen = screen;
  applyRoute(false);
}

/** Enseña la pantalla que toca según la ruta (el fragmento de la URL). */
function applyRoute(moveFocus: boolean): void {
  route = parseRoute(location.hash);
  const onPlay = route.kind === "jugar";
  settingsScreen.hidden = !onPlay || playScreen !== "ajustes";
  gameScreen.hidden = !onPlay || playScreen !== "partida";
  reviewScreenRoot.hidden = !onPlay || playScreen !== "repaso";
  if (!onPlay || playScreen !== "repaso") review.hide();
  const onAbout = route.kind === "acerca";
  aboutScreen.hidden = !onAbout;
  linkPlay.removeAttribute("aria-current");
  linkLessons.removeAttribute("aria-current");
  for (const link of aboutLinks) {
    if (onAbout) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (onAbout) window.scrollTo(0, 0);
  else (onPlay ? linkPlay : linkLessons).setAttribute("aria-current", "page");
  if (onPlay) {
    lessonsScreen.hide();
    syncBeginnerLink();
    document.title = BASE_TITLE;
    // Al enseñar la partida (nueva, recuperada o de vuelta de las lecciones) se pinta y se reanuda lo que hubiera:
    // el coach y, si le toca, la máquina.
    if (playScreen === "partida") render();
    if (playScreen === "repaso") {
      stopCoach();
      stopThinking(); // al volver a la partida, render() reanuda a la máquina si le toca
      if (imported !== null) review.open(imported.game, "w", { kind: "pgn", intro: imported.intro });
      else review.open(game, ui.orientation);
    }
    onLessons = false;
    return;
  }
  onLessons = true;
  // Al irse a las lecciones se suelta lo que hubiera a medias en el tablero (selección, coronación, el diálogo) y
  // la máquina deja de pensar y el coach de revisar; al volver se retoman.
  promotion.close();
  ui.cancel();
  stopThinking();
  coachToken++;
  coachKey = null;
  coachClient?.cancel();
  closePeek(true);
  hintsGame = null; // al volver, las pistas empiezan de cero
  hintToken++;
  hintClient?.cancel();
  if (onAbout) {
    lessonsScreen.hide();
    document.title = `${ABOUT_TITLE} · Escaque`;
    if (moveFocus) byId<HTMLElement>("titulo-acerca").focus();
    return;
  }
  const shown = route.kind === "leccion" ? lessonsScreen.showLesson(route.id, moveFocus) : lessonsScreen.showList(moveFocus);
  document.title = shown === null || route.kind !== "leccion" ? `${LESSONS_TITLE} · Escaque` : `${shown} · ${LESSONS_TITLE} · Escaque`;
}

function checkedValue(name: string): string | undefined {
  return settingsForm.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;
}

function fillSettings(choice: SetupChoice): void {
  for (const [name, value] of [["nivel", choice.level], ["color", choice.color]] as const) {
    for (const input of settingsForm.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)) input.checked = input.value === value;
  }
}

function openSettings(): void {
  stopThinking();
  stopCoach();
  setMore(false);
  fillSettings(choiceOf(setup));
  resetStart();
  showScreen("ajustes");
  settingsForm.querySelector<HTMLInputElement>('input[name="nivel"]:checked')?.focus();
}

/** Lo elegido en el inicio; «Dos jugadores» es un botón de envío con su propio modo. */
function chosenSetup(mode: string | undefined): SetupChoice {
  return parseChoice({ mode: mode ?? "maquina", level: checkedValue("nivel"), color: checkedValue("color") });
}

settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const button = event.submitter instanceof HTMLButtonElement ? event.submitter : null;
  startGame(resolveSetup(chosenSetup(button?.name === "modo" ? button.value : undefined)));
});

// El tablero del inicio ya se juega: la primera jugada empieza la partida. Con «Negras» se ve desde tu lado
// y tocarlo empieza la partida, porque la primera jugada es de la máquina.
const startView = createBoard(byId("tablero-inicio"));
let startUi = newStartInteraction();

function newStartInteraction(): Interaction {
  const interaction = new Interaction(new Game());
  interaction.focus = "e2";
  return interaction;
}

function renderStart(): void {
  startView.setOrientation(startUi.orientation);
  startView.setPosition(START_FEN);
  startView.setMarks(startUi.marks());
  syncStartTabIndex();
}

function syncStartTabIndex(): void {
  for (const cell of startView.element.querySelectorAll<HTMLElement>("[data-square]")) cell.tabIndex = cell.dataset["square"] === startUi.focus ? 0 : -1;
}

function resetStart(): void {
  startUi = newStartInteraction();
  if (checkedValue("color") === "negras") {
    startUi.orientation = "b";
    startUi.focus = "e7";
  }
  renderStart();
}

attachBoardInput({
  view: startView,
  interaction: () => startUi,
  handle: (outcome) => {
    if (outcome.kind === "moved") {
      const { from, to } = outcome.record;
      const choice = chosenSetup(undefined);
      startGame({ mode: "maquina", level: choice.level, player: "w" });
      ui.click(from);
      handle(ui.click(to));
      return;
    }
    if (outcome.kind === "focus") syncStartTabIndex();
    else renderStart();
  },
  render: renderStart,
  focusBoard: () => {
    if (settingsScreen.hidden) focusBoard(); // la jugada ha empezado la partida: el foco sigue en el tablero que se ve
    else startView.squareElement(startUi.focus).focus({ preventScroll: true });
  },
  syncTabIndex: syncStartTabIndex,
  promotionOpen: () => false,
  enabled: () => checkedValue("color") !== "negras",
});
function startAsBlack(): void {
  if (checkedValue("color") === "negras") startGame(resolveSetup(chosenSetup(undefined)));
}
startView.element.addEventListener("click", startAsBlack);
startView.element.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  if (checkedValue("color") !== "negras") return;
  event.preventDefault();
  startAsBlack();
});
settingsForm.addEventListener("change", resetStart);

// Con una partida a medias se pide confirmación; el foco empieza en «Seguir jugando», la opción segura.
// Si no hay jugadas, o la partida ya terminó, no hay nada que perder.
newGameButton.addEventListener("click", () => {
  if (game.totalPlies === 0 || game.isOver) {
    openSettings();
    return;
  }
  confirmText.textContent = newGameWarning(game.totalPlies);
  confirmDialog.showModal();
  keepPlayingButton.focus();
});

moreButton.addEventListener("click", () => setMore(!moreOpen));
moreHintButton.addEventListener("click", openHints);

reviewButton.addEventListener("click", () => showScreen("repaso"));

// --- PGN: exportar la partida a la vista y cargar una para repasarla ---------

exportPgnButton.addEventListener("click", () => {
  const { filename, text } = exportGame(game, setup, new Date());
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Se libera después: algunos navegadores leen el blob tras el clic.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  exportedFen = game.fen;
  exportFile.textContent = filename;
  exportNotice.hidden = false;
  announce(`Partida descargada como ${filename}.`);
});

function hideExportNotice(): void {
  exportedFen = null;
  exportNotice.hidden = true;
}

function showPgnError(message: string): void {
  pgnErrorText.textContent = message;
  pgnError.hidden = false;
  pgnField.setAttribute("aria-invalid", "true");
  pgnField.setAttribute("aria-describedby", "pgn-ayuda pgn-error");
}

function clearPgnError(): void {
  pgnError.hidden = true;
  pgnErrorText.textContent = "";
  pgnField.removeAttribute("aria-invalid");
  pgnField.setAttribute("aria-describedby", "pgn-ayuda");
}

// Al corregir el texto, el aviso de un intento anterior ya no vale.
pgnField.addEventListener("input", clearPgnError);

loadPgnButton.addEventListener("click", () => {
  clearPgnError();
  pgnDialog.showModal();
  pgnField.focus();
});

function closePgnDialog(): void {
  pgnFileToken++; // una lectura de archivo a medias ya no escribe en el campo
  pgnDialog.close();
  loadPgnButton.focus();
}

pgnCancel.addEventListener("click", closePgnDialog);
pgnDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closePgnDialog();
});

pgnChoose.addEventListener("click", () => pgnFile.click());
pgnFile.addEventListener("change", () => {
  const file = pgnFile.files?.[0];
  pgnFile.value = ""; // el mismo archivo se puede volver a elegir
  if (file === undefined) return;
  clearPgnError();
  pgnFileName.textContent = file.name;
  if (fileTooLarge(file.size)) {
    showPgnError(PGN_TEXT.tooLarge);
    return;
  }
  const token = ++pgnFileToken;
  file.text().then(
    (text) => {
      if (token !== pgnFileToken) return;
      pgnField.value = text;
      pgnField.focus();
    },
    () => {
      if (token === pgnFileToken) showPgnError(PGN_TEXT.unreadable);
    },
  );
});

pgnLoad.addEventListener("click", () => {
  let next: { game: Game; intro: string };
  try {
    const pgn = parsePgn(pgnField.value);
    const { game: loaded, cut } = gameFromPgn(pgn);
    next = { game: loaded, intro: importIntro(pgn, cut) };
  } catch (error) {
    showPgnError(loadError(error));
    return;
  }
  clearPgnError();
  pgnFileToken++;
  pgnDialog.close();
  imported = next;
  showScreen("repaso");
});

// La revancha repite modo, nivel y color.
rematchButton.addEventListener("click", () => startGame(setup.mode === "maquina" ? { ...setup } : setup));

function closeConfirm(start: boolean): void {
  confirmDialog.close();
  if (start) openSettings();
  else newGameButton.focus();
}

keepPlayingButton.addEventListener("click", () => closeConfirm(false));
startButton.addEventListener("click", () => closeConfirm(true));
// Escape equivale a seguir jugando.
confirmDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeConfirm(false);
});

rotateButton.addEventListener("click", () => {
  ui.orientation = ui.orientation === "w" ? "b" : "w";
  announce(`Tablero visto desde las ${ui.orientation === "w" ? "blancas" : "negras"}.`);
  render();
});

undoButton.addEventListener("click", () => {
  if (setup.mode === "maquina") {
    const target = undoTarget(game, setup.player);
    if (target === null) return;
    machineFailed = false;
    const steps = game.ply - target;
    handle(ui.goTo(target));
    announce(steps === 1 ? "Jugada deshecha." : "Jugadas deshechas.");
  } else handle(ui.undo());
  if (undoButton.disabled) focusBoard();
});

redoButton.addEventListener("click", () => {
  if (setup.mode === "maquina") {
    const target = redoTarget(game, setup.player);
    if (target === null) return;
    const steps = target - game.ply;
    handle(ui.goTo(target));
    announce(steps === 1 ? "Jugada rehecha." : "Jugadas rehechas.");
  } else handle(ui.redo());
  if (redoButton.disabled) undoButton.focus();
});

window.addEventListener("hashchange", () => applyRoute(true));

if (recovered !== null) {
  // Una partida contra la máquina guardada en pleno turno suyo se retoma: piensa y juega.
  if (setup.mode === "maquina") normalizePly(game, setup.player);
  showScreen("partida"); // pinta la partida al enseñarla
  if (game.totalPlies > 0) announce("Partida recuperada.");
} else {
  fillSettings(DEFAULT_CHOICE);
  resetStart();
  showScreen("ajustes");
}

// App instalable: service worker y avisos de instalar, sin conexión y versión nueva.
// El aviso de instalar vive en la pantalla de inicio; si desaparece al pulsarlo, el foco pasa al título de la pantalla.
startPwa(byId("avisos"), byId("aviso-instalar"), () => settingsTitle.focus());
