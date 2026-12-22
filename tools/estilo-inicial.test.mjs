// El estilo guardado se aplica antes de la primera pintura, para que no se vea un destello de otro color.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STYLE_KEY, STYLES } from "../dist/src/ui/estilos.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("el script de arranque lee la misma clave y no es un módulo", () => {
  const source = read("../dist/src/ui/estilo-inicial.js");
  assert.ok(source.includes(`"${STYLE_KEY}"`));
  assert.ok(source.includes('"data-estilo"'));
  assert.ok(!/^\s*(import|export)\b/m.test(source));
});

test("va en la cabecera, antes de las hojas de estilo", () => {
  const html = read("../index.html");
  const tag = html.indexOf('<script src="dist/src/ui/estilo-inicial.js"></script>');
  assert.ok(tag > 0 && tag < html.indexOf('rel="stylesheet"'));
});

test("el selector ofrece los nueve estilos, en el mismo orden", () => {
  const values = [...read("../index.html").matchAll(/name="estilo" value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(values, [...STYLES]);
});
