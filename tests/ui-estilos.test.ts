// Los nueve estilos (issue #109): valores válidos, guardado, lectura defensiva y arranque sin parpadeo.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyStyle, isStyle, loadStyle, saveStyle, shownStyle, STYLE_KEY, STYLE_NAME, STYLES, THEME_COLOR } from "../src/ui/estilos.js";
import type { KeyValueStore } from "../src/ui/save.js";

function memoryStore(initial?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(STYLE_KEY, initial);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe("estilos a elegir", () => {
  it("son nueve, con nombre en español y color de la barra del navegador", () => {
    assert.deepEqual(
      STYLES.map((s) => STYLE_NAME[s]),
      ["Azul", "Granate", "Contraste", "Ónix", "Esmeralda", "Medianoche", "Cobre", "Mármol", "Titanio"],
    );
    for (const style of STYLES) assert.match(THEME_COLOR[style], /^#[0-9a-f]{6}$/);
  });

  it("solo acepta los nombres conocidos", () => {
    for (const style of STYLES) assert.equal(isStyle(style), true);
    for (const v of ["", "Azul", "bosque", "toString", null, undefined, 3, {}]) assert.equal(isStyle(v), false);
  });

  it("sin elección guardada manda el dispositivo: Azul, u Ónix en modo oscuro", () => {
    assert.equal(loadStyle(memoryStore()), null);
    assert.equal(loadStyle(null), null);
    assert.equal(shownStyle(null, false), "azul");
    assert.equal(shownStyle(null, true), "onix");
    assert.equal(shownStyle("cobre", true), "cobre");
  });

  it("guarda y recupera la elección", () => {
    const store = memoryStore();
    saveStyle(store, "marmol");
    assert.equal(store.data.get(STYLE_KEY), "marmol");
    assert.equal(loadStyle(store), "marmol");
  });

  it("descarta un valor guardado que no es válido", () => {
    const store = memoryStore("<script>");
    assert.equal(loadStyle(store), null);
    assert.equal(store.data.has(STYLE_KEY), false);
  });

  it("no falla si el almacenamiento lanza", () => {
    const fail = (): never => {
      throw new Error("bloqueado");
    };
    const broken: KeyValueStore = { getItem: fail, setItem: fail, removeItem: fail };
    assert.equal(loadStyle(broken), null);
    assert.doesNotThrow(() => saveStyle(broken, "titanio"));
  });

  it("el estilo elegido pone el atributo; sin elegir, lo quita", () => {
    const attrs = new Map<string, string>();
    const target = { setAttribute: (n: string, v: string) => void attrs.set(n, v), removeAttribute: (n: string) => void attrs.delete(n) };
    applyStyle(target, "azul");
    assert.equal(attrs.get("data-estilo"), "azul", "Azul elegido manda también en un dispositivo oscuro");
    applyStyle(target, null);
    assert.equal(attrs.has("data-estilo"), false);
  });
});
