// Acierto del coach (issue #108): la muestra, su referencia y el resultado publicado son
// coherentes entre sí, y las métricas cuentan lo que dicen.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Position, moveToUci } from "../src/core/index.js";
import { filaDeAcierto, generarMuestra, proporcion, resumirAcierto } from "../tools/acierto-core.js";
import type { FilaAcierto, Muestra, ResumenAcierto } from "../tools/acierto-core.js";
import type { Referencia } from "../tools/banco-core.js";
import { nodeProcess } from "../tools/node.js";

const fs = nodeProcess().getBuiltinModule("node:fs");
const leer = <T>(ruta: string): T => JSON.parse(fs.readFileSync(ruta, "utf8")) as T;
const muestra = leer<Muestra>("bench/muestra-partidas.json");
const referencia = leer<Referencia>("bench/referencia-muestra.json");
const resultado = leer<{ analisis: number; resumen: ResumenAcierto; filas: FilaAcierto[] }>("bench/resultados/acierto-coach.json");

describe("muestra de partidas", () => {
  it("sale de las semillas: nadie ha escogido las posiciones", () => {
    const { aperturas } = leer<{ aperturas: { jugadas: string }[] }>("bench/aperturas.json");
    const primeras = generarMuestra(3, aperturas.map((a) => a.jugadas.split(" ")));
    assert.ok(primeras.length > 0);
    assert.deepEqual(muestra.posiciones.slice(0, primeras.length), primeras);
  });

  it("la referencia valora todas las jugadas legales de cada posición", () => {
    assert.equal(Object.keys(referencia.posiciones).length, muestra.posiciones.length);
    for (const p of muestra.posiciones) {
      const ref = referencia.posiciones[p.id];
      assert.equal(ref?.fen, p.fen, p.id);
      const legales = Position.fromFen(p.fen).legalMoves().map(moveToUci).sort();
      assert.deepEqual(ref!.jugadas.map((j) => j.uci).sort(), legales, p.id);
      assert.ok(legales.includes(p.jugada), p.id);
    }
  });

  it("el resultado publicado sale de sus filas y de la referencia", () => {
    assert.equal(resultado.filas.length, muestra.posiciones.length);
    assert.equal(resultado.analisis, resultado.filas.length);
    const filas = resultado.filas.map((f, i) => filaDeAcierto(muestra.posiciones[i]!, referencia.posiciones[f.id]!, f.coach, f.mejorCoach));
    assert.deepEqual(filas, resultado.filas);
    assert.deepEqual(resumirAcierto(filas), resultado.resumen);
  });
});

describe("README", () => {
  it("publica las cifras del resultado guardado, incluidas las que dejan mal al coach", () => {
    const readme = fs.readFileSync("README.md", "utf8");
    const seccion = readme.slice(readme.indexOf("### Cuánto acierta el coach"), readme.indexOf("### Limitaciones conocidas"));
    const r = resultado.resumen;
    for (const p of [r.errorONo, r.errorONoSinAvisar, r.mismoVeredicto, r.erroresDetectados, r.gravesDetectados, r.erroresNoVistos, r.avisosAcertados, r.avisosFalsos, r.mejorEquivalente]) {
      const porcentaje = (x: number): number => Math.round(x * 100);
      const cifra = `${p.casos} de ${p.total} (${porcentaje(p.casos / p.total)} %) | ${porcentaje(p.desde)} % a ${porcentaje(p.hasta)} % |`;
      assert.ok(seccion.includes(cifra), `falta «${cifra}»`);
    }
  });
});

describe("métricas de acierto", () => {
  const fila = (referencia: FilaAcierto["referencia"], coach: FilaAcierto["coach"], mejorEquivalente = true): FilaAcierto => ({
    id: "x",
    jugada: "e2e4",
    mejorCoach: "e2e4",
    referencia,
    coach,
    mejorEquivalente,
  });

  it("cuenta aciertos, errores no vistos y avisos falsos", () => {
    const r = resumirAcierto([
      fila("mejor", "mejor"),
      fila("mejor", "buena"),
      fila("mejor", "error"), // aviso falso
      fila("error-grave", "error"),
      fila("error-grave", "mejor", false), // no visto
      fila("error", "imprecision"), // ni detectado ni llamado bueno
    ]);
    const casos = (p: { casos: number; total: number }): number[] => [p.casos, p.total];
    assert.deepEqual(casos(r.mismoVeredicto), [1, 6]);
    assert.deepEqual(casos(r.aUnPaso), [4, 6]);
    assert.deepEqual(casos(r.errorONo), [3, 6]);
    assert.deepEqual(casos(r.errorONoSinAvisar), [3, 6]);
    assert.deepEqual(casos(r.erroresDetectados), [1, 3]);
    assert.deepEqual(casos(r.gravesDetectados), [1, 2]);
    assert.deepEqual(casos(r.erroresNoVistos), [1, 3]);
    assert.deepEqual(casos(r.avisosAcertados), [1, 2]);
    assert.deepEqual(casos(r.avisosFalsos), [1, 2]);
    assert.deepEqual(casos(r.mejorEquivalente), [5, 6]);
    assert.equal(r.matriz["error-grave"].mejor, 1);
  });

  it("el intervalo de Wilson contiene la proporción y se estrecha con más casos", () => {
    const pocos = proporcion(9, 10);
    const muchos = proporcion(900, 1000);
    assert.deepEqual([pocos.desde, pocos.hasta], [0.596, 0.982]);
    assert.ok(muchos.desde > pocos.desde && muchos.hasta < pocos.hasta && muchos.desde < 0.9 && muchos.hasta > 0.9);
    assert.deepEqual(proporcion(0, 0), { casos: 0, total: 0, desde: 0, hasta: 1 });
  });
});
