// Panel del coach (diseño: docs/design/design-system/components/Coach y lienzo «Coach …»).
// Pinta los estados del coach sobre el esqueleto de index.html. Todo el texto
// entra con textContent; solo los iconos son marcado fijo. El panel nunca toma
// el foco, y solo el veredicto (`role="status"`) se anuncia: al cambiar de
// estado se reescribe el contenido de esa misma región, que no se destruye.
import type { SquareMark } from "../coach/index.js";
import { COACH_TEXT, glueNumbers, type EvaluationView, type FindingView, type HintsView, type ReportView } from "./coach.js";

const SVG = (inner: string): string =>
  `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">${inner}</svg>`;
const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.8"';
const ICON_GRAVE = SVG(`<path d="M10 2 18.5 17.5H1.5Z" ${STROKE} stroke-linejoin="round"/><path d="M10 7.5v5M10 14.6v.4" ${STROKE} stroke-linecap="round"/>`);
const ICON_DUDOSA = SVG(`<circle cx="10" cy="10" r="8" ${STROKE} stroke-dasharray="3 2.4"/><path d="M10 6v4.5M10 13.2v.4" ${STROKE} stroke-linecap="round"/>`);
const ICON_MATE = SVG(`<path d="M7 3h6M10 3v3M6 17h8M7.5 17l.8-7a3 3 0 1 1 3.4 0l.8 7" ${STROKE} stroke-linecap="round" stroke-linejoin="round"/>`);
// Marcas de las dos líneas (issue #87): la forma de la flecha de cada jugada, como en la leyenda del tablero.
const MARK_PLAYED = `<svg class="linea__marca" viewBox="0 0 28 12" aria-hidden="true" focusable="false"><path class="flecha flecha--tuya" d="M2 6H20"/><path class="flecha-punta--tuya" d="M19.5 2.5 25.5 6l-6 3.5Z"/></svg>`;
const MARK_BEST = `<svg class="linea__marca" viewBox="0 0 28 12" aria-hidden="true" focusable="false"><path class="flecha flecha--mejor" d="M2 6H20"/><path class="flecha-punta--mejor" d="M19 1.5 26 6l-7 4.5Z"/></svg>`;
const FINDING_ICON = { "mate-en-1": ICON_MATE, "pieza-colgando": ICON_GRAVE, "captura-gratis": ICON_DUDOSA } as const;

/** Dónde está el panel y cómo se escribe la jugada. Por defecto, el coach de la partida. */
export interface CoachPanelOptions {
  /** Prefijo de los id del esqueleto: `<prefijo>`, `<prefijo>-jugada`, `-veredicto`, `-resumen` y `-avisos`. */
  readonly prefix?: string;
  /** Contenido de la línea de la jugada; por defecto, «6. Cxf7» con «Jugada revisada» para el lector de pantalla. */
  readonly moveLine?: (label: string) => Node[];
  /** Nivel de los títulos de los avisos: un nivel por debajo del título del panel. Por defecto, h3. */
  readonly subheading?: "h3" | "h4";
  /**
   * «Ver la mejor»: se llama con `true` al pedir la vista de la posición de antes y con `false` al volver.
   */
  readonly onBest: (active: boolean) => void;
  /** Texto del botón para volver; por defecto, «Volver a la partida». */
  readonly returnText?: string;
  /** Nombre de la línea jugada; por defecto, «Tu jugada» (en el repaso puede ser del rival). */
  readonly playedName?: string;
  /** «Dame una pista» y «Pedir pista n de 3». Sin esta opción el panel no tiene pistas. */
  readonly onHint?: () => void;
  /** Abre o cierra la vista de las pistas. */
  readonly onHintsOpen?: (open: boolean) => void;
}

export interface CoachPanel {
  /** Antes de la primera jugada (o sin jugada que revisar). */
  showEmpty(): void;
  showReviewing(label: string): void;
  showFailed(label: string): void;
  /**
   * Informe de una jugada. `spoken` es un texto oculto que se lee antes del
   * veredicto (en el repaso, «14. Th2, blancas. »).
   */
  showReport(view: ReportView, spoken?: string): void;
  /**
   * Jugada todavía sin informe (en el repaso): `spoken` se anuncia y `text` se
   * ve; con `busy`, la barra de «pensando».
   */
  showWaiting(label: string, spoken: string, text: string, busy: boolean): void;
  /** Quita las casillas marcadas por «Ver en el tablero». */
  clearMarks(): void;
  /** El botón de la mejor jugada dice «Volver a la partida» mientras se ve la posición de antes. */
  setBestActive(active: boolean): void;
  /** Pinta el bloque de pistas (CAL-394). */
  setHints(view: HintsView): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`Falta el elemento #${id}`);
  return node as T;
}

/** Texto con la jugada destacada en mono, como en el diseño. */
function textWithSan(text: string, san: string | null): Node[] {
  if (san === null || san === "") return [document.createTextNode(text)];
  const nodes: Node[] = [];
  let rest = text;
  for (let at = rest.indexOf(san); at >= 0; at = rest.indexOf(san)) {
    if (at > 0) nodes.push(document.createTextNode(rest.slice(0, at)));
    nodes.push(el("span", "coach__san", san));
    rest = rest.slice(at + san.length);
  }
  if (rest !== "") nodes.push(document.createTextNode(rest));
  return nodes;
}

/** Número de una pista en su casilla; el lector de pantalla oye «Pista 1 de 3». */
export function hintNumber(number: number, total: number): HTMLElement {
  const box = el("strong", "pistas__numero");
  box.append(el("span", "solo-lector", "Pista "), String(number), el("span", "solo-lector", ` de ${total}`));
  return box;
}

/** Texto de una pista ya pintada («Pista 1 de 3» + el texto), para saber si ha cambiado. */
const hintItemText = (index: number, text: string | undefined): string => `Pista ${index + 1} de 3${text ?? ""}`;

/** La evaluación en ocho escaques: los blancos, lo que mandan las blancas. */
function evaluationSquares(evaluation: EvaluationView): HTMLElement {
  const row = el("span", "coach__escaques");
  row.setAttribute("aria-hidden", "true");
  const white = Math.round(evaluation.percent / 12.5);
  for (let i = 0; i < 8; i++) row.append(el("i", i < white ? "" : "negra"));
  return row;
}

function evaluationValue(evaluation: EvaluationView): Node[] {
  return [el("span", "coach__valor", evaluation.value), document.createTextNode(evaluation.rest)];
}

function evaluationRow(label: string, evaluation: EvaluationView): HTMLElement {
  const row = el("div");
  const detail = el("dd");
  const text = el("span");
  text.append(...evaluationValue(evaluation));
  detail.append(evaluationSquares(evaluation), text);
  row.append(el("dt", undefined, label), detail);
  return row;
}

/** Una línea de la lista: la marca de su flecha, su nombre y las jugadas. */
function lineItem(kind: "tuya" | "mejor", mark: string, name: string, moves: Node[]): HTMLLIElement {
  const item = el("li", `linea linea--${kind}`);
  const label = el("span", "linea__nombre");
  const icon = el("span");
  icon.innerHTML = mark; // marcado fijo, sin datos
  label.append(icon.firstElementChild!, document.createTextNode(name));
  const text = el("span", "coach__san linea__jugadas");
  text.append(...moves);
  item.append(label, text);
  return item;
}

/**
 * Las dos líneas, como sus flechas en el tablero: la de tu jugada, con la respuesta clave subrayada y nombrada
 * para el lector de pantalla, y la de la mejor. Solo texto: sin controles.
 */
function twoLines(view: ReportView, playedName: string): HTMLElement {
  const list = el("ul", "lineas");
  list.setAttribute("role", "list"); // con list-style:none, Safari quita la semántica de lista
  list.setAttribute("aria-label", COACH_TEXT.linesTitle);
  const moves: Node[] = [];
  if (view.playedLine === null) moves.push(document.createTextNode(glueNumbers(view.label)));
  view.playedLine?.moves.forEach((move, i) => {
    if (i > 0) moves.push(document.createTextNode(" "));
    if (i === view.playedLine!.key) {
      const key = el("span", "linea__clave", glueNumbers(move));
      key.append(el("span", "oculto", COACH_TEXT.keyReply));
      moves.push(key);
    } else moves.push(document.createTextNode(glueNumbers(move)));
  });
  list.append(
    lineItem("tuya", MARK_PLAYED, playedName, moves),
    lineItem("mejor", MARK_BEST, COACH_TEXT.bestLineName, [document.createTextNode(glueNumbers(view.line === "" ? view.best! : view.line))]),
  );
  return list;
}

export function createCoachPanel(onMarks: (marks: readonly SquareMark[]) => void, options: CoachPanelOptions): CoachPanel {
  const prefix = options.prefix ?? "coach";
  const moveLine = options.moveLine ?? ((label: string): Node[] => [el("span", "oculto", COACH_TEXT.reviewedMove), document.createTextNode(label)]);
  const sub = options.subheading ?? "h3";
  const root = byId<HTMLElement>(prefix);
  const move = byId<HTMLElement>(`${prefix}-jugada`);
  const verdict = byId<HTMLElement>(`${prefix}-veredicto`);
  const summary = byId<HTMLElement>(`${prefix}-resumen`);
  const side = byId<HTMLElement>(`${prefix}-avisos`);

  // Pistas para la jugada que toca (CAL-394): solo en el coach de la partida.
  const hints =
    options.onHint === undefined
      ? null
      : {
          root: byId<HTMLElement>(`${prefix}-pistas`),
          note: byId<HTMLElement>(`${prefix}-pistas-nota`),
          list: byId<HTMLOListElement>(`${prefix}-pistas-lista`),
          bar: byId<HTMLElement>(`${prefix}-pistas-barra`),
          button: byId<HTMLButtonElement>(`${prefix}-pistas-boton`),
          open: byId<HTMLButtonElement>(`${prefix}-pista`),
          back: byId<HTMLButtonElement>(`${prefix}-pistas-volver`),
          title: byId<HTMLElement>(`${prefix}-pistas-titulo`),
        };
  if (hints !== null) {
    hints.button.addEventListener("click", () => {
      if (hints.button.getAttribute("aria-disabled") !== "true") options.onHint?.();
    });
    hints.open.addEventListener("click", () => {
      if (hints.open.getAttribute("aria-disabled") !== "true") options.onHintsOpen?.(true);
    });
    hints.back.addEventListener("click", () => options.onHintsOpen?.(false));
  }
  let active: number | null = null;
  let findings: readonly FindingView[] = [];
  const bestButton = byId<HTMLButtonElement>(`${prefix}-mejor`);
  let bestSan = "";
  let bestActive = false;

  const setMove = (label: string): void => {
    move.hidden = label === "";
    move.replaceChildren(...moveLine(label));
  };

  /** Deja la región viva vacía: lo que no es un veredicto no se anuncia. */
  const clearVerdict = (): void => {
    verdict.replaceChildren();
    // Sin `hidden`: una región viva que pasa de display:none a visible junto a su texto puede no anunciarse.
    verdict.className = "coach__veredicto coach__veredicto--vacio";
  };

  const syncBest = (): void => {
    bestButton.hidden = bestSan === "";
    bestButton.textContent = bestActive ? (options.returnText ?? COACH_TEXT.returnToGame) : `${COACH_TEXT.bestButton}${bestSan}`;
  };
  // El botón es fijo: al pulsarlo conserva el foco.
  bestButton.addEventListener("click", () => {
    bestActive = !bestActive;
    syncBest();
    options.onBest(bestActive);
  });

  const reset = (): void => {
    active = null;
    findings = [];
    if (bestActive) options.onBest(false);
    bestActive = false;
    bestSan = "";
    syncBest();
    onMarks([]);
    side.replaceChildren();
    side.hidden = true;
  };

  const syncActive = (): void => {
    side.querySelectorAll<HTMLElement>("[data-aviso]").forEach((item) => {
      const index = Number(item.dataset["aviso"]);
      const on = index === active;
      item.classList.toggle("coach__aviso--activo", on);
      const button = item.querySelector("button")!;
      const finding = findings[index]!;
      button.textContent = on ? COACH_TEXT.hide : COACH_TEXT.show;
      button.setAttribute("aria-label", `${on ? COACH_TEXT.hide : COACH_TEXT.show}: ${finding.label}`);
    });
  };

  side.addEventListener("click", (event) => {
    const item = (event.target as Element).closest<HTMLElement>("[data-aviso]");
    if (item === null || !(event.target as Element).closest("button")) return;
    const index = Number(item.dataset["aviso"]);
    active = active === index ? null : index;
    syncActive(); // sin reconstruir: el botón pulsado conserva el foco
    onMarks(active === null ? [] : findings[index]!.marks);
  });

  return {
    showEmpty() {
      reset();
      root.removeAttribute("aria-busy");
      setMove("");
      clearVerdict();
      summary.replaceChildren(el("p", "coach__frase", COACH_TEXT.emptyTitle), el("p", "coach__texto", COACH_TEXT.emptyText));
    },

    showReviewing(label) {
      reset();
      root.setAttribute("aria-busy", "true");
      setMove(label);
      clearVerdict();
      const bar = el("div", "espera");
      bar.setAttribute("aria-hidden", "true");
      summary.replaceChildren(el("p", "coach__frase", COACH_TEXT.reviewingTitle), el("p", "coach__texto", COACH_TEXT.reviewingText), bar);
    },

    showFailed(label) {
      reset();
      root.removeAttribute("aria-busy");
      setMove(label);
      // El fallo sí se anuncia: es lo que sustituye al veredicto que no llega.
      verdict.className = "coach__veredicto";
      verdict.replaceChildren(el("span", "coach__frase", COACH_TEXT.failedTitle));
      summary.replaceChildren(el("p", "coach__texto", COACH_TEXT.failedText));
    },

    showWaiting(label, spoken, text, busy) {
      reset();
      // Sin aria-busy: lo oculto de `spoken` tiene que anunciarse.
      root.removeAttribute("aria-busy");
      setMove(label);
      clearVerdict();
      verdict.append(el("span", "oculto", spoken));
      const parts: Node[] = [el("p", "coach__texto", text)];
      if (busy) {
        const bar = el("div", "espera");
        bar.setAttribute("aria-hidden", "true");
        parts.push(bar);
      }
      summary.replaceChildren(...parts);
    },

    showReport(view, spoken = "") {
      reset();
      root.removeAttribute("aria-busy");
      setMove(view.label);
      // Región viva: se reescribe su contenido, no se reemplaza el elemento.
      verdict.className = "coach__veredicto";
      const text = el("span");
      if (spoken !== "") text.append(el("span", "oculto", spoken));
      text.append(el("strong", undefined, view.verdictTitle));
      if (view.why !== "" && view.best !== null) text.append(el("span", "oculto", ` ${view.verdictText}`));
      verdict.replaceChildren(text);

      // A la vista: una frase y cómo queda la partida. Lo demás, en el detalle de la mejor jugada.
      const parts: Node[] = [];
      const detail = el("div", "coach__detalle");
      const evaluation = el("div", "coach__eval coach__breve");
      const now = el("div");
      const value = el("span");
      value.append(...evaluationValue(view.after));
      now.append(evaluationSquares(view.after), value);
      evaluation.append(now);
      if (view.best !== null) {
        const best = el("p", "coach__frase coach__mejor");
        best.append(document.createTextNode(COACH_TEXT.bestPrefix), el("span", "coach__san", view.best), document.createTextNode("."));
        if (view.why !== "") {
          const why = el("p", "coach__porque");
          why.append(el("span", "oculto", COACH_TEXT.whyPrefix), ...textWithSan(view.why, view.best.replace(/[+#]$/, "")));
          parts.push(why);
        } else parts.push(el("p", "coach__texto", view.verdictText));
        parts.unshift(best);
        detail.append(twoLines(view, options.playedName ?? COACH_TEXT.playedLineName));
        const list = el("dl", "coach__eval");
        list.append(evaluationRow("Antes", view.before), evaluationRow("Después", view.after));
        detail.append(list);
        parts.push(evaluation, detail);
      } else parts.push(el("p", "coach__texto", view.verdictText), evaluation);
      summary.replaceChildren(...parts);
      bestSan = view.best ?? "";
      syncBest();

      findings = view.findings;
      side.hidden = findings.length === 0;
      if (findings.length === 0) return;
      const ul = el("ul", "coach__avisos");
      ul.setAttribute("aria-label", "Avisos del coach");
      findings.forEach((finding, index) => {
        const li = el("li", "coach__aviso");
        li.dataset["aviso"] = String(index);
        const title = el(sub, "coach__aviso-titulo");
        const iconHolder = el("span");
        iconHolder.innerHTML = FINDING_ICON[finding.kind];
        title.append(iconHolder.firstElementChild!, document.createTextNode(finding.title));
        const p = el("p");
        p.append(...textWithSan(finding.message, finding.san));
        const button = el("button", "boton");
        button.type = "button";
        li.append(title, p, button);
        ul.append(li);
      });
      side.replaceChildren(ul);
      syncActive();
    },

    setBestActive(on) {
      if (bestActive === on) return;
      bestActive = on;
      syncBest();
    },

    setHints(view) {
      if (hints === null) return;
      hints.root.hidden = !view.visible;
      hints.open.hidden = !view.visible;
      hints.open.textContent = view.items.length > 0 ? COACH_TEXT.hintReopen : COACH_TEXT.hintOpen;
      // Mientras piensa la máquina el botón sigue en su sitio, inactivo, para que el panel no salte.
      if (view.button === null) hints.open.setAttribute("aria-disabled", "true");
      else hints.open.removeAttribute("aria-disabled");
      hints.title.textContent = view.items.length === 0 ? "Pista" : `Pista ${view.items.length} de 3`;
      hints.note.hidden = view.note === null;
      hints.note.textContent = view.note ?? "";
      hints.bar.hidden = !view.busy;
      // La lista es una región viva: solo se añade la pista nueva, para que no se relean las anteriores.
      const current = [...hints.list.children].map((li) => li.textContent ?? "");
      const same = current.every((text, i) => text === hintItemText(i, view.items[i]));
      if (!same || view.items.length < current.length) hints.list.replaceChildren();
      for (let i = hints.list.children.length; i < view.items.length; i++) {
        const li = el("li");
        li.append(hintNumber(i + 1, 3), document.createTextNode(view.items[i]!));
        hints.list.append(li);
      }
      hints.list.hidden = view.items.length === 0;
      hints.button.hidden = view.button === null;
      if (view.button !== null) {
        hints.button.textContent = view.button.text;
        // aria-disabled y no `disabled`: un botón desactivado pierde el foco de quien acaba de pulsarlo.
        if (view.button.disabled) hints.button.setAttribute("aria-disabled", "true");
        else hints.button.removeAttribute("aria-disabled");
      }
    },

    clearMarks() {
      if (active === null) return;
      active = null;
      syncActive();
      onMarks([]);
    },
  };
}
