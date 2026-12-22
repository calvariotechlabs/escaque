// Celebración al ganar: unos escaques saltan una vez del resultado. Estilos en src/ui/partida.css. Sin estilos en línea (CSP).
import { CONFETTI_COUNT } from "./identity.js";

/**
 * Diez escaques salen de `host` una vez (700 ms). Con «reducir movimiento» no hay celebración:
 * el resultado ya se lee. No anuncia nada al lector de pantalla (`host` es decorativo).
 */
export function celebrate(host: HTMLElement, reducedMotion: boolean): void {
  host.replaceChildren();
  if (reducedMotion) return;
  for (let i = 0; i < CONFETTI_COUNT; i++) {
    const piece = document.createElement("span");
    piece.className = "confeti__escaque";
    host.append(piece);
  }
  // Se quitan al acabar; el temporizador cubre el caso de que la animación no llegue a correr.
  const pieces = [...host.children];
  const clear = (): void => pieces.forEach((piece) => piece.remove());
  pieces[pieces.length - 1]!.addEventListener("animationend", clear, { once: true });
  window.setTimeout(clear, 1200);
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
