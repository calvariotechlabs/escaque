// Foco del teclado y paneles al cambiar de estado: fallos que encontró la revisión de código del rediseño (issue #109).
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


/** Mate del loco con blancas contra la máquina: partida perdida, ya terminada. */
const LOST = { v: 2, fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", moves: ["f2f3", "e7e5", "g2g4", "d8h4"], ply: 4, orientation: "w", mode: "maquina", level: "facil", player: "w" };

/** Con blancas, 3. a3 deja el caballo colgando y después llega el mate: esa jugada tiene aviso y otra mejor. */
const HANGING = { ...LOST, moves: "b1c3 d7d5 h2h3 d5d4 a2a3 d4c3 f2f3 e7e5 g2g4 d8h4".split(" "), ply: 10 };

describe("foco y paneles tras cambiar de estado", () => {
  let page;
  let visit = 0;
  const open = async (hash, saved = null) => {
    await page.goto(base + "/?limpiar#/lecciones");
    await page.eval(`localStorage.clear()`);
    if (saved !== null) await page.eval(`localStorage.setItem('escaque:partida', ${JSON.stringify(JSON.stringify(saved))})`);
    await page.goto(base + `/?foco=${++visit}${hash}`);
  };
  const text = (id) => page.eval(`document.getElementById('${id}').textContent`);

  before(async () => {
    page = await browser.newPage();
    await page.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  });

  test("al deshacer una partida terminada, el coach revisa la jugada que queda", async () => {
    await open("#/jugar", LOST);
    await page.waitFor(`!document.getElementById('resultado').hidden`, { what: "resultado" });
    await page.eval(`document.getElementById('deshacer').click()`);
    await page.waitFor(`document.getElementById('resultado').hidden`, { what: "la partida, otra vez en juego" });
    assert.match(await text("coach"), /f3/, "el panel del coach habla de f3, la última jugada propia");
  });

  test("tras mover, el foco del tablero queda en la casilla de llegada", async () => {
    await open("#/jugar");
    await page.waitFor(`!document.getElementById('pantalla-ajustes').hidden`, { what: "inicio" });
    await page.eval(`document.getElementById('empezar-partida').click()`);
    await page.waitFor(`document.activeElement.closest('#tablero')`, { what: "foco en el tablero" });
    for (const [type, square] of [["mousePressed", "e2"], ["mouseMoved", "e3"], ["mouseMoved", "e4"], ["mouseReleased", "e4"]]) {
      const at = await page.eval(`(() => { const r = document.querySelector('#tablero [data-square=${square}]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      await page.call("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
    }
    assert.equal(await page.eval(`document.activeElement.dataset.square`), "e4");
  });

  test("en el repaso, enseñar un aviso cierra «Ver la mejor»", async () => {
    await open("#/jugar", HANGING);
    await page.waitFor(`!document.getElementById('resultado').hidden`, { what: "resultado" });
    await page.eval(`document.getElementById('repasar').click()`);
    await page.waitFor(`document.querySelector('[data-paso=anterior]') && !document.getElementById('pantalla-repaso').hidden`, { what: "repaso" });
    await page.eval(`document.querySelector('[data-paso=final]').click(); for (let i = 0; i < 5; i++) document.querySelector('[data-paso=anterior]').click()`);
    await page.waitFor(`document.querySelector('#rep-coach [data-aviso] button') && !document.getElementById('rep-coach-mejor').hidden`, { what: "informe de a3" });
    await page.eval(`document.getElementById('rep-coach-mejor').click()`);
    assert.ok((await page.eval(`document.querySelectorAll('#repaso-tablero path.flecha').length`)) > 0, "se ven las flechas de la mejor");
    await page.eval(`document.querySelector('#rep-coach [data-aviso] button').click()`);
    assert.equal(await page.eval(`document.querySelectorAll('#repaso-tablero path.flecha').length`), 0, "vuelve la posición de la jugada");
    assert.equal(await page.eval(`document.getElementById('rep-coach-mejor').getAttribute('aria-pressed') === 'true'`), false);
  });

  test("la primera pista de una lección también se anuncia", async () => {
    await open("#/lecciones/el-tablero");
    await page.waitFor(`!document.getElementById('pantalla-leccion').hidden`, { what: "lección" });
    await page.eval(`document.getElementById('leccion-pedir-pista').click()`);
    const hint = await text("leccion-pistas");
    assert.ok(hint.length > 5);
    assert.equal((await text("leccion-anuncio")).replace("Pista 1 de 3. ", "Pista 1 de 3"), hint);
  });

  test("al cerrar un aviso durante la partida, el foco va al tablero que se ve", async () => {
    await open("#/jugar");
    await page.waitFor(`!document.getElementById('pantalla-ajustes').hidden`, { what: "inicio" });
    await page.eval(`document.getElementById('empezar-partida').click()`);
    await page.waitFor(`document.activeElement.closest('#tablero')`, { what: "partida" });
    await page.eval(`window.dispatchEvent(new Event('offline'))`);
    await page.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Entendido' && b.getClientRects().length > 0)`, { what: "aviso sin conexión" });
    await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Entendido' && x.getClientRects().length > 0); b.focus(); b.click(); })()`);
    assert.equal(await page.eval(`Boolean(document.activeElement.closest('#tablero'))`), true);
  });
});
