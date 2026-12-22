// Prueba de extremo a extremo del tablero a elegir (CAL-397): Bosque por defecto, Nogal elegido y recordado,
// y un valor guardado inválido. Chrome real manejado por tools/cdp.mjs.
// Uso: npm run test:e2e (monta el sitio y lo sirve en un puerto libre).
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { launchBrowser } from "../tools/cdp.mjs";

let server;
let browser;
let base;

/** Un puerto libre (serve.mjs no sabe elegir uno solo). */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["tools/serve.mjs"], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("El servidor no arrancó")), 10000);
    server.stdout.on("data", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  browser = await launchBrowser();
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    server?.kill(); // aunque falle el cierre de Chrome: un servidor vivo dejaría colgada la CI
  }
});


const look = (page) =>
  page.eval(`(() => {
    const css = (e, p) => getComputedStyle(e)[p];
    return { casilla: css(document.querySelector('.tablero .casilla--oscura'), 'backgroundColor'), estilo: document.documentElement.getAttribute('data-estilo'), elegido: document.querySelector('#selector-estilo input:checked').value, nombre: document.getElementById('estilo-nombre').textContent, barra: document.querySelector('meta[name=theme-color]').content, fuente: css(document.body, 'fontFamily') };
  })()`);
const ready = (page) => page.waitFor(`document.querySelector('.tablero .casilla--oscura') && document.querySelector('#selector-estilo input:checked')`, { what: "tablero y selector" });
const scheme = (page, value) => page.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });

describe("estilo a elegir de extremo a extremo (issue #109)", () => {
  let page;
  before(async () => {
    page = await browser.newPage();
  });

  test("sin elegir nada se ve Azul, u Ónix si el dispositivo está en modo oscuro", async () => {
    await scheme(page, "light");
    await page.goto(base + "/#/jugar");
    await ready(page);
    const light = await look(page);
    assert.equal(light.casilla, "rgb(102, 133, 242)");
    assert.equal(light.estilo, null);
    assert.equal(light.elegido, "azul");
    assert.match(light.fuente, /Gabarito/);
    await scheme(page, "dark");
    await page.waitFor(`document.querySelector('#selector-estilo input:checked').value === 'onix'`, { what: "Ónix en modo oscuro" });
    const dark = await look(page);
    assert.equal(dark.casilla, "rgb(75, 75, 82)");
    assert.equal(dark.nombre, "Ónix");
    assert.equal(dark.barra, "#111113");
    await scheme(page, "light");
  });

  test("los nueve estilos cambian el tablero y dicen su nombre", async () => {
    // Azul ya está marcado al entrar: elegir otro antes hace que también Azul cuente como cambio.
    await page.eval(`document.querySelector('#selector-estilo input[value=titanio]').click()`);
    const seen = new Set();
    const names = [];
    for (const id of await page.eval(`[...document.querySelectorAll('#selector-estilo input')].map((i) => i.value)`)) {
      await page.eval(`document.querySelector('#selector-estilo input[value=${id}]').click()`);
      const now = await look(page);
      assert.equal(now.estilo, id);
      seen.add(now.casilla);
      names.push(now.nombre);
    }
    assert.equal(seen.size, 9, "cada estilo tiene su propio color de casilla");
    assert.deepEqual(names, ["Azul", "Granate", "Contraste", "Ónix", "Esmeralda", "Medianoche", "Cobre", "Mármol", "Titanio"]);
  });

  test("el elegido se recuerda al recargar, manda sobre el modo oscuro y está puesto antes de pintar", async () => {
    await page.eval(`document.querySelector('#selector-estilo input[value=esmeralda]').click()`);
    await scheme(page, "dark");
    await page.reload();
    await page.waitFor(`document.documentElement.dataset.estilo === 'esmeralda'`, { what: "Esmeralda recordado" });
    await ready(page);
    assert.equal((await look(page)).casilla, "rgb(55, 137, 107)");
    assert.equal((await look(page)).elegido, "esmeralda");
    await scheme(page, "light");
  });

  test("un valor guardado que no es válido vuelve al de entrada", async () => {
    await page.eval(`localStorage.setItem('escaque:estilo', 'x<y')`);
    await page.reload();
    await ready(page);
    assert.equal((await look(page)).estilo, null);
    assert.equal((await look(page)).elegido, "azul");
  });

  test("los nueve se eligen también con el teclado y tienen nombre", async () => {
    const names = await page.eval(`[...document.querySelectorAll('#selector-estilo input')].map((i) => (i.getAttribute('aria-label') ?? i.labels[0]?.textContent ?? '').trim())`);
    assert.equal(names.length, 9);
    assert.ok(names.every((n) => n !== ""), names.join(", "));
    await page.eval(`document.querySelector('#selector-estilo input:checked').focus()`);
    await page.press("ArrowRight");
    assert.equal((await look(page)).estilo, "granate");
  });

  test("sin errores en la consola", () => assert.deepEqual(page.errors, []));
});
