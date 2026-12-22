# Acierto del coach en partidas · 2026-12-22

500 jugadas al azar de partidas generadas con errores de aficionado, juzgadas por el coach (profundidad 4, sin reloj) y comparadas con Stockfish 17.1 (4000000 nodos por posición). Metodología en bench/README.md.

| Pregunta | Resultado |
|---|---|
| ¿Coinciden en si la jugada es un error? | 467 de 500 (93 %; IC 95 %: 91 % a 95 %) |
| La misma pregunta, si nunca avisara de un error | 451 de 500 (90 %; IC 95 %: 87 % a 93 %) |
| Mismo veredicto de los cinco | 298 de 500 (60 %; IC 95 %: 55 % a 64 %) |
| Mismo veredicto o el de al lado | 450 de 500 (90 %; IC 95 %: 87 % a 92 %) |
| Errores que detecta (Error o Error grave) | 22 de 49 (45 %; IC 95 %: 32 % a 59 %) |
| Errores graves que detecta | 16 de 28 (57 %; IC 95 %: 39 % a 74 %) |
| Errores que llama «Mejor» o «Buena» | 14 de 49 (29 %; IC 95 %: 18 % a 42 %) |
| Cuando dice «Error» o «Error grave», lo es | 22 de 28 (79 %; IC 95 %: 61 % a 90 %) |
| Cuando dice «Error» o «Error grave», la jugada era buena | 1 de 28 (4 %; IC 95 %: 1 % a 18 %) |
| La jugada que recomienda vale como la mejor (≤ 30 cp) | 375 de 500 (75 %; IC 95 %: 71 % a 79 %) |

Matriz de veredictos (filas: Stockfish; columnas: coach):

| Stockfish \ Coach | mejor | buena | imprecision | error | error-grave |
|---|---|---|---|---|---|
| mejor | 213 | 46 | 18 | 0 | 0 |
| buena | 41 | 50 | 34 | 1 | 0 |
| imprecision | 7 | 16 | 20 | 3 | 2 |
| error | 2 | 8 | 5 | 3 | 3 |
| error-grave | 3 | 1 | 8 | 4 | 12 |
