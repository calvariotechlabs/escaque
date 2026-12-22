// Pantallas de las lecciones guiadas: la lista y cada lección (diseño: docs/design, componente Lessons).
// Los datos y la validación son de `src/lessons`; aquí solo se pinta, se lleva el progreso
// (guardado en el dispositivo) y se conecta el tablero. Todo el texto se escribe con
// textContent o atributos, nunca como HTML.
import type { PieceType } from "../core/index.js";
import { celebrate, prefersReducedMotion } from "./brand.js";
import type { Lesson, LessonGroup } from "../lessons/types.js";
import { attachBoardInput } from "./board-input.js";
import { createBoard, type BoardView, type Mark } from "./board.js";
import { Interaction, type Outcome } from "./interaction.js";
import { LessonSession, type CheckLessonMove, type Feedback } from "./lesson-session.js";
import { completeLesson, completedCount, loadProgress, openLesson, saveProgress, stateOf, type LessonProgress, type LessonState } from "./lessons-progress.js";
import * as text from "./lessons-text.js";
import { ENGINE_NAME, moveAnnouncement, statusMessage } from "./notation.js";
import { hintNumber } from "./coach-panel.js";
import { pieceIcon } from "./pieces.js";
import type { PromotionDialog } from "./promotion.js";
import { lessonHash, LESSONS_HASH, PLAY_HASH } from "./routes.js";
import type { KeyValueStore } from "./save.js";

export interface LessonsDeps {
  readonly lessons: readonly Lesson[];
  readonly check: CheckLessonMove;
  readonly store: KeyValueStore | null;
  readonly promotion: PromotionDialog;
}

export interface LessonsScreen {
  /** Enseña la lista de lecciones. Devuelve el título de la pantalla (para el título de la pestaña). */
  showList(focus: boolean): string;
  /** Enseña una lección. Devuelve el título de la pantalla, o `null` si no existe (entonces enseña la lista). */
  showLesson(id: string, focus: boolean): string | null;
  hide(): void;
  /** El progreso guardado, tal como lo lleva la pantalla (también si no se pudo guardar en el dispositivo). */
  progress(): LessonProgress;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta el elemento #${id}`);
  return el as T;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, content?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

/** Pieza que ilustra cada lección en la lista; las que no están llevan un peón. */
const LESSON_PIECE: Readonly<Record<string, PieceType>> = {
  "el-tablero": "r",
  "la-torre": "r",
  "el-alfil": "b",
  "la-dama": "q",
  "el-caballo": "n",
  "el-peon": "p",
  "el-rey": "k",
  "el-jaque": "k",
  "el-jaque-mate": "k",
  enroque: "k",
  "captura-al-paso": "p",
  "corona-sin-ahogar": "q",
  "mate-del-pasillo": "r",
  horquilla: "n",
  "mate-de-la-escalera": "r",
};

// --- Progreso ------------------------------------------------------------------

/** Progreso de un grupo: «1 de 9 completadas» y un escaque por lección (lleno, completada; borde grueso, la abierta). */
function progressLine(lessons: readonly Lesson[], progress: LessonProgress): HTMLElement {
  const box = el("div", "progreso");
  const label = el("p");
  label.append(el("strong", undefined, `${completedCount(progress, lessons.map((l) => l.id))} de ${lessons.length}`), " completadas");
  const squares = el("div", "progreso__escaques");
  squares.setAttribute("aria-hidden", "true");
  for (const lesson of lessons) squares.append(el("i", progress.done.has(lesson.id) ? "hecha" : lesson.id === progress.current ? "abierta" : ""));
  box.append(label, squares);
  return box;
}

const GROUPS: readonly LessonGroup[] = ["primeros-pasos", "tacticas"];

export function createLessonsScreen(deps: LessonsDeps): LessonsScreen {
  const { lessons, check, store, promotion } = deps;
  const ids = lessons.map((l) => l.id);
  let progress: LessonProgress = loadProgress(store, ids);
  const groupOf = (group: LessonGroup): readonly Lesson[] => lessons.filter((l) => l.group === group);

  const listScreen = byId<HTMLElement>("pantalla-lecciones");
  const listTitle = byId<HTMLElement>("titulo-lecciones");
  const listIntro = byId<HTMLElement>("lecciones-intro");
  const groupsBox = byId<HTMLElement>("lecciones-grupos");

  const lessonScreen = byId<HTMLElement>("pantalla-leccion");
  const position = byId<HTMLElement>("leccion-posicion");
  const title = byId<HTMLElement>("leccion-titulo");
  const goal = byId<HTMLElement>("leccion-objetivo");
  const howBox = byId<HTMLElement>("leccion-como");
  const howText = byId<HTMLElement>("leccion-como-texto");
  const counter = byId<HTMLElement>("leccion-contador");
  const helpStatus = byId<HTMLElement>("leccion-ayuda-estado");
  const helpButton = byId<HTMLButtonElement>("leccion-ver-casillas");
  const turnText = byId<HTMLElement>("leccion-estado-texto");
  const boardBox = byId<HTMLElement>("leccion-tablero");
  const feedback = byId<HTMLElement>("leccion-retro");
  const hintList = byId<HTMLOListElement>("leccion-pistas");
  const hintBox = byId<HTMLElement>("leccion-zona-pistas");
  const hintButton = byId<HTMLButtonElement>("leccion-pedir-pista");
  const restartButton = byId<HTMLButtonElement>("leccion-reiniciar");
  const announcer = byId<HTMLElement>("leccion-anuncio");

  let view: BoardView | null = null;
  let session: LessonSession | null = null;
  /** Partida de la lección que hay pintada (ver `render`). */
  let drawnGame: unknown = null;
  let ui: Interaction | null = null;

  function persist(next: LessonProgress): void {
    progress = next;
    saveProgress(store, progress);
  }

  function announce(message: string): void {
    announcer.textContent = message;
  }

  // --- Lista -----------------------------------------------------------------------

  function card(lesson: Lesson): HTMLLIElement {
    const state = stateOf(progress, lesson.id);
    const link = el("a", "leccion");
    link.href = lessonHash(lesson.id);
    if (state === "completada") link.classList.add("leccion--hecha");
    if (state === "en-curso") link.classList.add("leccion--curso");
    const heading = el("span", "leccion__titulo");
    heading.append(el("span", "oculto", text.groupLessonLabel(lesson.group, lesson.number)), lesson.title);
    const piece = el("span", "leccion__pieza");
    piece.innerHTML = pieceIcon(LESSON_PIECE[lesson.id] ?? "p"); // marcado fijo, sin datos
    const status = el("strong", "leccion__estado", text.stateLabel(state, progress.done.get(lesson.id) ?? 0, progress.helped.has(lesson.id)));
    link.append(heading, piece, el("span", "leccion__resumen", lesson.summary), el("span", "leccion__meta", text.movesLabel(lesson.steps.length)), status);
    const item = el("li");
    item.append(link);
    return item;
  }

  /** Un grupo de la lista: título, descripción, su progreso y sus lecciones. */
  function groupSection(group: LessonGroup): HTMLElement {
    const members = groupOf(group);
    const section = el("section", "bloque-lecciones");
    const headingId = `grupo-${group}`;
    section.setAttribute("aria-labelledby", headingId);
    const head = el("div", "bloque-lecciones__cab");
    const h = el("h3", "titulo", text.GROUP_TITLE[group]);
    h.id = headingId;
    head.append(h, progressLine(members, progress));
    const list = el("ol", "lecciones");
    list.setAttribute("role", "list");
    list.setAttribute("aria-label", text.groupListLabel(group));
    list.append(...members.map(card));
    section.append(head, list);
    return section;
  }

  function renderList(): void {
    listIntro.textContent = text.LIST_INTRO;
    const present = GROUPS.filter((g) => groupOf(g).length > 0);
    groupsBox.replaceChildren(...present.map(groupSection));
  }

  // --- Una lección ----------------------------------------------------------------

  function ensureBoard(): BoardView {
    if (view !== null) return view;
    const board = createBoard(boardBox);
    view = board;
    attachBoardInput({
      view: board,
      interaction: () => ui!,
      handle,
      render,
      focusBoard,
      syncTabIndex,
      promotionOpen: () => promotion.isOpen,
      enabled: () => session !== null && !session.solved,
    });
    return board;
  }

  function focusBoard(): void {
    // Resuelta la lección, el foco se queda en «Siguiente lección».
    if (session !== null && session.solved) return;
    if (view !== null && ui !== null) view.squareElement(ui.focus).focus({ preventScroll: true });
  }

  function syncTabIndex(): void {
    if (view === null || ui === null) return;
    for (const cell of view.element.querySelectorAll<HTMLElement>("[data-square]")) {
      cell.tabIndex = cell.dataset["square"] === ui.focus ? 0 : -1;
    }
  }

  function marks(): Map<string, Mark[]> {
    const s = session!;
    const all: Map<string, Mark[]> = ui!.marks();
    const add = (square: string, mark: Mark): void => {
      const existing = all.get(square);
      if (existing === undefined) all.set(square, [mark]);
      else if (!existing.includes(mark)) existing.push(mark);
    };
    // Tras un paso sin respuesta la partida se rehace: la última jugada la guarda la sesión.
    if (s.game.lastMove === null && s.lastMove !== null) {
      add(s.lastMove.from, "last-move-from");
      add(s.lastMove.to, "last-move-to");
    }
    const hint = s.hintMarks();
    if (hint !== null) {
      add(hint.from, "selected");
      add(hint.to, "target");
    }
    const targets = s.helpTargets();
    if (s.helpOn && s.helpSquare !== null) {
      add(s.helpSquare, "selected");
      for (const square of targets) add(square, s.game.pieceAt(square) === null ? "target" : "capture");
    }
    const goalSquare = s.goalSquare();
    if (goalSquare !== null) add(goalSquare, "meta");
    return all;
  }

  function render(): void {
    if (view === null || session === null || ui === null) return;
    const game = session.game;
    view.setOrientation(ui.orientation);
    // Al abrir o repetir una lección el tablero cambia de golpe; dentro de ella, cada jugada se anima.
    const board = view;
    if (game === drawnGame) board.setPosition(game.fen);
    else board.withoutAnimation(() => board.setPosition(game.fen));
    drawnGame = game;
    view.setMarks(marks());
    syncTabIndex();
    turnText.textContent = statusMessage(game.status, game.turn, game.inCheck);
    renderHintControls();
    renderHelp();
    renderCounter();
  }

  function renderHelp(): void {
    const s = session!;
    helpButton.hidden = s.lesson.helpPiece === undefined;
    helpButton.textContent = s.helpOn ? text.HIDE_SQUARES : text.SHOW_SQUARES;
    helpButton.disabled = s.solved;
  }

  function renderCounter(): void {
    const s = session!;
    const noun = s.lesson.counter;
    counter.hidden = noun === undefined;
    if (noun === undefined) return;
    counter.textContent = text.counterText(s.captures, s.totalSteps);
  }

  /** Texto de la ayuda (región de estado): las casillas marcadas, o nada si está apagada. */
  function updateHelpStatus(): void {
    const s = session!;
    helpStatus.textContent = s.helpOn ? text.helpAnnouncement(s.helpTargets(), s.goalSquare()) : "";
  }

  function renderHintControls(): void {
    const s = session!;
    hintButton.textContent = text.hintButtonLabel(s.hintsShown, s.lesson.hints.length);
    hintButton.disabled = !s.canAskHint;
    hintBox.hidden = s.hintsShown === 0;
  }

  function lessonHeader(lesson: Lesson): void {
    const members = groupOf(lesson.group);
    position.textContent = text.groupLessonPosition(lesson.group, lesson.number, members.length);
    title.textContent = lesson.title;
  }

  /** Interacción nueva sobre la partida de la sesión (al empezar y tras un paso sin respuesta, que rehace la partida). */
  function bindInteraction(focus: string | null): void {
    const s = session!;
    ui = new Interaction(s.game);
    ui.player = s.lesson.side;
    ui.orientation = s.lesson.side;
    if (focus === null) ui.focusKing(s.lesson.side);
    else ui.focus = focus;
  }

  function startRun(lesson: Lesson): void {
    const board = ensureBoard();
    session = new LessonSession(lesson, check);
    // La pieza de la ayuda es la del ejercicio: el foco del teclado empieza en ella.
    bindInteraction(lesson.helpPiece ?? null);
    board.setOrientation(lesson.side);
    feedback.replaceChildren();
    hintList.replaceChildren();
    goal.textContent = lesson.goal;
    howBox.hidden = lesson.howItMoves === undefined;
    howText.textContent = lesson.howItMoves ?? "";
    lessonScreen.classList.remove("leccion-pagina--superada");
    helpStatus.textContent = "";
    lessonHeader(lesson);
    render();
  }

  function addHint(number: number, body: string): void {
    const total = session!.lesson.hints.length;
    const item = el("li");
    item.append(hintNumber(number, total), body);
    hintList.append(item);
    // La lista está oculta hasta la primera pista, y una región que aparece ya llena no siempre se lee: lo dice el anuncio.
    announce(`Pista ${number} de ${total}. ${body}`);
  }

  function retroBox(failed: boolean, heading: string, ...lines: string[]): HTMLElement {
    const box = el("section", failed ? "retro retro--fallo" : "retro");
    box.append(el("h3", "subtitulo", heading), ...lines.map((line) => el("p", undefined, line)));
    return box;
  }

  /** Lección (o bloque) superada: ocupa el sitio del objetivo y de los botones de la lección. */
  function showSolvedBox(kicker: string, heading: string, lines: readonly string[], members: readonly Lesson[], actions: readonly HTMLElement[]): void {
    const banner = el("div", "superada__texto");
    const confetti = el("span", "confeti");
    confetti.setAttribute("aria-hidden", "true");
    banner.append(el("p", "superada__antetitulo", kicker), el("h3", "titular", heading), ...lines.map((line) => el("p", undefined, line)), confetti);
    const row = el("div", "superada__acciones");
    row.append(...actions);
    feedback.replaceChildren(banner, progressLine(members, progress), row);
    lessonScreen.classList.add("leccion-pagina--superada");
    render();
    celebrate(confetti, prefersReducedMotion());
    actions[0]!.focus({ preventScroll: true });
    banner.scrollIntoView({ block: "nearest" });
  }

  /** La siguiente lección sin completar de su mismo grupo, dando la vuelta; `null` si el grupo está completo. */
  function nextLesson(current: Lesson): Lesson | null {
    const members = groupOf(current.group);
    const start = members.indexOf(current);
    for (let step = 1; step < members.length; step++) {
      const candidate = members[(start + step) % members.length]!;
      if (!progress.done.has(candidate.id)) return candidate;
    }
    return null;
  }

  function actionLink(label: string, href: string, variant: string): HTMLAnchorElement {
    const a = el("a", `bloque bloque--${variant}`, label);
    a.href = href;
    return a;
  }

  function repeatButton(): HTMLButtonElement {
    const b = el("button", "bloque bloque--fuerte", text.REPEAT_LESSON);
    b.type = "button";
    b.addEventListener("click", () => restart(true));
    return b;
  }

  function showSolved(hints: number, helped: boolean): void {
    const s = session!;
    helpStatus.textContent = ""; // la ayuda se apaga al resolver: sus casillas ya no están marcadas
    const lesson = s.lesson;
    const members = groupOf(lesson.group);
    persist(completeLesson(progress, lesson.id, hints, helped));
    const next = nextLesson(lesson);
    const groupDone = completedCount(progress, members.map((l) => l.id)) === members.length;
    const usedSentence = lesson.helpPiece === undefined ? text.hintsUsed(hints) : text.helpUsedSentence(hints, helped);
    const all = actionLink(text.ALL_LESSONS, LESSONS_HASH, "panel");
    if (groupDone && lesson.group === "primeros-pasos") {
      // Final del bloque de iniciación: de aquí se pasa a las tácticas o a jugar.
      const tactics = groupOf("tacticas");
      const first = tactics.find((l) => !progress.done.has(l.id)) ?? tactics[0];
      const actions = first === undefined ? [actionLink(text.PLAY_GAME, PLAY_HASH, "acento")] : [actionLink(text.START_TACTICS, lessonHash(first.id), "acento"), actionLink(text.PLAY_GAME, PLAY_HASH, "fuerte")];
      showSolvedBox(text.BLOCK_DONE_KICKER, text.BLOCK_DONE_TITLE, [text.BLOCK_DONE_TEXT], members, [...actions, all]);
    } else if (groupDone) {
      showSolvedBox(text.BLOCK_DONE_KICKER, text.ALL_DONE_TITLE(members.length), [`${text.CORRECT} ${lesson.success}`, `${text.ALL_DONE_TEXT} ${usedSentence}`], members, [
        actionLink(text.PLAY_ENGINE, PLAY_HASH, "acento"),
        repeatButton(),
        all,
      ]);
    } else {
      const forward = next === null ? [] : [actionLink(text.nextLessonLabel(next.title), lessonHash(next.id), "acento")];
      const actions = forward.length === 0 ? [actionLink(text.ALL_LESSONS, LESSONS_HASH, "acento"), repeatButton()] : [...forward, repeatButton(), all];
      showSolvedBox(`${text.LESSON_DONE_KICKER}: ${lesson.title}`, text.CORRECT, [`${lesson.success} ${usedSentence}`], members, actions);
    }
  }

  function showFeedback(result: Feedback, from: string): void {
    const s = session!;
    switch (result.kind) {
      case "correcto":
        showSolved(result.hints, result.helped);
        return;
      case "sigue": {
        // El rival no mueve: la partida se ha rehecho con el turno del alumno.
        bindInteraction(ui!.focus);
        feedback.replaceChildren(retroBox(false, text.intermediateTitle(result.step, s.totalSteps), text.NO_REPLY));
        if (s.helpOn) updateHelpStatus();
        break;
      }
      case "paso": {
        feedback.replaceChildren(retroBox(false, text.intermediateTitle(result.step, s.totalSteps), text.rivalReply(ENGINE_NAME, result.reply.san)));
        break;
      }
      case "fallo": {
        feedback.replaceChildren(retroBox(true, text.INCORRECT, result.reason, text.attemptLabel(result.attempt)));
        ui!.focus = from;
        break;
      }
    }
    render();
  }

  function handle(outcome: Outcome): void {
    const s = session;
    const u = ui;
    if (s === null || u === null) return;
    switch (outcome.kind) {
      case "focus":
        syncTabIndex();
        return;
      case "moved": {
        u.focus = outcome.record.to;
        announce(moveAnnouncement(outcome.record));
        showFeedback(s.judge(outcome.record), outcome.record.from);
        return;
      }
      case "promotion":
        render();
        openPromotion();
        return;
      default:
        break;
    }
    render();
  }

  function openPromotion(): void {
    promotion.open(session!.game.turn, {
      choose: (piece) => closePromotion(() => ui!.choosePromotion(piece)),
      cancel: () => closePromotion(() => ui!.cancel()),
    });
  }

  function closePromotion(action: () => Outcome): void {
    const origin = ui!.pendingPromotion?.from;
    const outcome = action();
    promotion.close();
    if (outcome.kind === "deselected" && origin !== undefined) ui!.focus = origin;
    handle(outcome);
    focusBoard();
  }

  function restart(focusBoardAfter: boolean): void {
    if (session === null) return;
    const lesson = session.lesson;
    promotion.close();
    startRun(lesson);
    announce(text.RESTARTED);
    if (focusBoardAfter) focusBoard();
  }

  hintButton.addEventListener("click", () => {
    const s = session;
    if (s === null) return;
    const hint = s.askHint();
    if (hint === null) return;
    addHint(hint.number, hint.text);
    render();
    // Al pedir la última pista el botón se desactiva: el foco pasa al tablero para no perderse.
    if (!s.canAskHint) focusBoard();
  });

  restartButton.addEventListener("click", () => restart(true));

  helpButton.addEventListener("click", () => {
    const s = session;
    if (s === null) return;
    s.toggleHelp();
    updateHelpStatus();
    render();
  });

  // --- Pantallas ---------------------------------------------------------------------

  return {
    showList(focus) {
      lessonScreen.hidden = true;
      promotion.close();
      renderList();
      listScreen.hidden = false;
      if (focus) listTitle.focus({ preventScroll: false });
      return text.LESSONS_TITLE;
    },
    showLesson(id, focus) {
      const lesson = lessons.find((l) => l.id === id);
      if (lesson === undefined) {
        this.showList(focus);
        return null;
      }
      listScreen.hidden = true;
      persist(openLesson(progress, lesson.id));
      lessonScreen.hidden = false;
      startRun(lesson);
      if (focus) title.focus({ preventScroll: false });
      return lesson.title;
    },
    progress() {
      return progress;
    },
    hide() {
      promotion.close();
      listScreen.hidden = true;
      lessonScreen.hidden = true;
    },
  };
}
