Escaque es una app web para aprender ajedrez con motor propio (Alfil Beta). Toda la pantalla es un tablero: cada control ocupa casillas enteras. Un solo diseño, «Casilla a casilla», con nueve estilos de color. Se dibuja con DOM, CSS y SVG propios, sin librerías.

## Fundamentos de contenido

- Español, de tú y directo: «Te toca.», «Dame una pista», «Mueve una pieza y ya estás jugando.».
- Primero la conclusión, después el porqué: «Buena jugada.» y luego una frase.
- Jugadas en notación algebraica con letras españolas: C, A, T, D, R. Ejemplos: `e4`, `Cf3`, `Axe5+`, `O-O`, `e8=D`.
- Cada casilla se anuncia como «e4, peón blanco» o «e4, vacía».
- Sin emojis, sin exclamaciones, sin mayúsculas de énfasis. Los estados terminan en punto.

## La casilla

- **Una sola medida.** `--m` es una casilla. Tamaños, huecos y tipografía se calculan con ella.
- **Cuatro maquetaciones.** Móvil, 8 casillas de ancho. Tablet vertical, 12. Ancha, 16 por 10 (15 en pantallas 3:2 o menos anchas), sin desplazar la página. Baja (móvil apaisado o zoom del 200 %), el tablero fijo a la izquierda y el resto se desplaza a su derecha. Por debajo de 480 px de ancho, siempre la de móvil.
- **El fondo es tablero.** Escaques `fondo-1` y `fondo-2` alineados con los controles.
- **Nada salta.** El estado, las capturas y el coach tienen su sitio reservado.

## Color

- **Nueve estilos.** Azul, Granate, Contraste, Ónix, Esmeralda, Medianoche, Cobre, Mármol y Titanio. Azul de entrada, u Ónix si el equipo está en modo oscuro. En la app el elegido va en `<html data-estilo="…">`. Aquí Titanio está en los valores `titanio-*`, porque el sistema admite ocho temas; `boardThemes` de `tokens.json` lleva los nueve completos.
- **Un papel por color.** `turno`: a quién le toca. `acento`: la acción principal, una por pantalla. `fuerte`: la casilla de más peso. `panel` y `panel-2`: lo demás.
- **Brillo.** Ónix, Esmeralda, Medianoche, Cobre, Mármol y Titanio llevan un degradado a 105 grados en `turno`. Ónix y Mármol añaden una veta muy suave en las casillas, que se desplaza de una a otra para que no se repita.
- **Contraste.** Texto 4,5:1 y marcas 3:1 en los nueve; una prueba automática lo comprueba.

## Tipografía

Gabarito, una sola familia variable (400 a 900), servida desde el propio dominio, licencia SIL OFL. Titulares muy grandes y apretados en peso 800 (600 en los estilos con brillo); texto en 400; botones y jugadas en 700. Ningún texto por debajo de 16 px, salvo las coordenadas, que son decorativas.

## Forma y movimiento

- Ángulos rectos, sin sombras y sin líneas de separación: los bloques se distinguen por color.
- Se animan el recorrido de una pieza y la celebración al ganar. Con «reducir movimiento», nada.
- Botones de 48 px de alto como mínimo.

## Accesibilidad

- Todo se puede hacer con el teclado. El tablero es una rejilla con una sola casilla en la tabulación y flechas para moverse; el foco se queda en ella cuando contesta la máquina.
- Nada se distingue solo por color: la forma, el borde o la palabra lo dicen antes.
- Funciona con zoom del 400 % y con los colores forzados del sistema.

## Iconografía

Iconos de trazo propios de 24 px, siempre con su palabra. Las siluetas de las piezas hacen de icono en niveles y lecciones. El logo es la silueta del alfil. El icono de la app instalada y los logos horizontales del grupo Icono son de la identidad anterior.

## Cómo usar este sistema

`components/bundle.css` son las reglas reales de la app, con los valores de los nueve estilos incluidos y sin las maquetaciones de pantalla. Copia el marcado de cada vista previa. Las piezas están en `components/pieces.js` y como SVG en `assets/Piezas/`.
