// El Design System exportado (docs/design/design-system/tokens.json) y la hoja de la app (src/ui/tokens.css) dicen lo mismo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/ui/tokens.css");
const { boardThemes } = JSON.parse(read("docs/design/design-system/tokens.json"));

/** Variables de una regla de tokens.css. */
function declarations(selector) {
  const start = css.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, `falta ${selector} en tokens.css`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
}

test("los nueve estilos tienen los mismos valores en el Design System y en la app", () => {
  assert.equal(boardThemes.length, 9);
  const base = declarations(":root");
  for (const { id, values } of boardThemes) {
    const own = id === "azul" ? {} : declarations(`:root[data-estilo="${id}"]`);
    assert.deepEqual(values, { ...base, ...own }, id);
  }
});
