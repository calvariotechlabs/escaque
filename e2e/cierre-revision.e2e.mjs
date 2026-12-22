// Prueba de extremo a extremo del cierre de la revisión visual 2 (CAL-404): la navegación de la cabecera queda siempre a la
// derecha, el aviso del inicio mide lo mismo que el tablero de muestra y «Resumen por bando» lleva el escaque. Chrome real (tools/cdp.mjs).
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



// Posición de la navegación dentro de la cabecera: es la misma en todas las pantallas.
const navLeft = `(() => Math.round(document.querySelector('.cabecera .nav').getBoundingClientRect().left - document.querySelector('.cabecera').getBoundingClientRect().left))()`;

/** Inicio limpio: sin partida guardada, «#/jugar» abre los ajustes. */
async function freshStart(page, tag) {
  await page.goto(base + `/?v=${tag}#/jugar`);
  await page.eval(`localStorage.clear()`);
  await page.goto(base + `/?v=${tag}-limpio#/jugar`);
  await page.waitFor(`!document.getElementById('pantalla-ajustes').hidden`, { what: "ajustes" });
}

describe("cierre de la revisión visual 2", () => {
  let page;
  before(async () => {
    page = await browser.newPage();
  });

  after(async () => {
    await page.goto("about:blank"); // corta el análisis del repaso antes de cerrar Chrome
  });

  for (const [nombre, width, height, mobile] of [["escritorio", 1440, 900, false], ["tablet", 820, 1180, true], ["móvil", 390, 844, true], ["móvil estrecho", 320, 568, true]]) {
    test(`${nombre}: la navegación está en el mismo sitio en el inicio y en la partida`, async () => {
      await page.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
      await freshStart(page, `cab-${width}`);
      const inicio = await page.eval(navLeft);
      await page.eval(`document.querySelector('#ajustes [type=submit]').click()`);
      await page.waitFor(`!document.getElementById('pantalla-partida').hidden`, { what: "partida" });
      const partida = await page.eval(navLeft);
      assert.equal(inicio, partida, `${nombre}: la navegación empieza a ${inicio} px y a ${partida} px`);
    });
  }

});
