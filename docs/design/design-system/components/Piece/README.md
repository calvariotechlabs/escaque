Las doce piezas, dibujadas a mano: siluetas planas y anchas sobre una peana común, en un viewBox de 80×80.

**Quién lo aporta.** Una casilla con tamaño propio; la pieza la llena. Los degradados deben existir una vez por documento (`EscaquePieces.mount()`). En los estilos planos las paradas son del mismo color; en los estilos con brillo, no.

**Reglas.** La pieza es decorativa (`aria-hidden`): el nombre lo da la casilla. El contorno va por fuera (`paint-order: stroke`). Los colores salen de los tokens `piece-*`. La misma silueta en `currentColor` (`.icono-pieza`) sirve de icono en niveles y lecciones.

**No hagas.** Ni símbolos Unicode ni otro juego de piezas.
