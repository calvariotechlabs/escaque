// Mide cuánto acierta el coach en partidas normales (ver acierto-core.ts y bench/README.md).
//
//   npm run bench:acierto                    compara el coach con bench/referencia-muestra.json (1-3 minutos)
//   npm run bench:acierto -- --generar 125   vuelve a generar bench/muestra-partidas.json con 125 partidas
//
// No ejecuta Stockfish: la referencia se calcula aparte (tools/stockfish-ref.mjs --muestra).
import { COACH_LIMITS, analyzeMove } from "../src/coach/index.js";
import { VEREDICTOS, filaDeAcierto, generarMuestra, resumirAcierto } from "./acierto-core.js";
import type { FilaAcierto, Muestra, Proporcion, ResumenAcierto } from "./acierto-core.js";
import type { Referencia } from "./banco-core.js";
import { nodeProcess } from "./node.js";

const proc = nodeProcess();
const fs = proc.getBuiltinModule("node:fs");
const leer = (ruta: string): unknown => JSON.parse(fs.readFileSync(ruta, "utf8"));

const MUESTRA = "bench/muestra-partidas.json";
const RESULTADO = "bench/resultados/acierto-coach";

function generar(partidas: number): void {
  const { aperturas } = leer("bench/aperturas.json") as { aperturas: { jugadas: string }[] };
  const posiciones = generarMuestra(partidas, aperturas.map((a) => a.jugadas.split(" ")));
  const descripcion = `Jugadas al azar de ${partidas} partidas generadas (semillas 1 a ${partidas}, tools/acierto-core.ts). Ninguna está escogida a mano.`;
  fs.writeFileSync(MUESTRA, `{\n"descripcion": ${JSON.stringify(descripcion)},\n"posiciones": [\n${posiciones.map((p) => JSON.stringify(p)).join(",\n")}\n]\n}\n`);
  proc.stdout.write(`${posiciones.length} posiciones en ${MUESTRA}. Falta valorarlas: node tools/stockfish-ref.mjs <binario> --muestra\n`);
}

const pct = (x: number): string => `${Math.round(x * 100)} %`;
const celda = (p: Proporcion): string => `${p.casos} de ${p.total} (${p.total === 0 ? "—" : pct(p.casos / p.total)}; IC 95 %: ${pct(p.desde)} a ${pct(p.hasta)})`;

function markdown(r: ResumenAcierto, fecha: string, analisis: number, referencia: Referencia): string {
  const l = [
    `# Acierto del coach en partidas · ${fecha}`,
    "",
    `${analisis} jugadas al azar de partidas generadas con errores de aficionado, juzgadas por el coach (profundidad ${COACH_LIMITS.maxDepth}, sin reloj) y comparadas con ${String(referencia.metodologia["motor"])} (${String(referencia.metodologia["nodosPorPosicion"])} nodos por posición). Metodología en bench/README.md.`,
    "",
    "| Pregunta | Resultado |",
    "|---|---|",
    `| ¿Coinciden en si la jugada es un error? | ${celda(r.errorONo)} |`,
    `| La misma pregunta, si nunca avisara de un error | ${celda(r.errorONoSinAvisar)} |`,
    `| Mismo veredicto de los cinco | ${celda(r.mismoVeredicto)} |`,
    `| Mismo veredicto o el de al lado | ${celda(r.aUnPaso)} |`,
    `| Errores que detecta (Error o Error grave) | ${celda(r.erroresDetectados)} |`,
    `| Errores graves que detecta | ${celda(r.gravesDetectados)} |`,
    `| Errores que llama «Mejor» o «Buena» | ${celda(r.erroresNoVistos)} |`,
    `| Cuando dice «Error» o «Error grave», lo es | ${celda(r.avisosAcertados)} |`,
    `| Cuando dice «Error» o «Error grave», la jugada era buena | ${celda(r.avisosFalsos)} |`,
    `| La jugada que recomienda vale como la mejor (≤ 30 cp) | ${celda(r.mejorEquivalente)} |`,
    "",
    "Matriz de veredictos (filas: Stockfish; columnas: coach):",
    "",
    `| Stockfish \\ Coach | ${VEREDICTOS.join(" | ")} |`,
    `|---|${VEREDICTOS.map(() => "---").join("|")}|`,
    ...VEREDICTOS.map((f) => `| ${f} | ${VEREDICTOS.map((c) => r.matriz[f][c]).join(" | ")} |`),
  ];
  return `${l.join("\n")}\n`;
}

function medir(): void {
  const { posiciones } = leer(MUESTRA) as Muestra;
  const referencia = leer("bench/referencia-muestra.json") as Referencia;
  const filas: FilaAcierto[] = posiciones.map((p) => {
    const ref = referencia.posiciones[p.id];
    if (ref === undefined || ref.fen !== p.fen) throw new Error(`${p.id}: la referencia no es de esta muestra`);
    const informe = analyzeMove({ fen: p.fen }, p.jugada, { limits: { maxDepth: COACH_LIMITS.maxDepth } });
    return filaDeAcierto(p, ref, informe.verdict, informe.best.uci);
  });
  const resumen = resumirAcierto(filas);
  const fecha = new Date().toISOString().slice(0, 10);
  const informe = markdown(resumen, fecha, filas.length, referencia);
  fs.writeFileSync(`${RESULTADO}.json`, `{\n"fecha": ${JSON.stringify(fecha)},\n"analisis": ${filas.length},\n"referencia": ${JSON.stringify(referencia.metodologia)},\n"resumen": ${JSON.stringify(resumen)},\n"filas": [\n${filas.map((f) => JSON.stringify(f)).join(",\n")}\n]\n}\n`);
  fs.writeFileSync(`${RESULTADO}.md`, informe);
  proc.stdout.write(informe);
}

const [opcion, valor] = proc.argv.slice(2);
if (opcion === undefined) medir();
else if (opcion === "--generar" && /^[1-9]\d{0,3}$/.test(valor ?? "")) generar(Number(valor));
else throw new Error("Uso: npm run bench:acierto [-- --generar partidas]");
