El tablero 8×8, visto desde las blancas o desde las negras, con las coordenadas dentro de las casillas.

**Quién lo aporta.** Una FEN y la orientación. Cada casilla mide exactamente `--m`, la medida de toda la página: por eso los controles y el fondo se alinean con él.

**Marcado.** Raíz `.tablero`; rejilla `role="grid"`, una `role="row"` por fila y una `role="gridcell"` por casilla (`data-square="e4"`, `aria-label="e4, peón blanco"`). Las coordenadas (`.coord`) llevan `aria-hidden="true"`: números en la columna de la izquierda y letras en la fila de abajo, y se invierten al girar.

**No hagas.** Sin esquinas redondeadas, sin sombra, sin marco.
