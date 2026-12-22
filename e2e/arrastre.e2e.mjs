// Pruebas de extremo a extremo del arrastre de piezas con el dedo, sin dependencias: Chrome real manejado por
// tools/cdp.mjs, con pantalla de móvil y toques de verdad (Input.dispatchTouchEvent).
// Comprueban que arrastrar mueve la pieza sin desplazar la página, también en las lecciones, y que un gesto
// que el navegador deja a medias (Safari en iOS puede no mandar ni pointerup ni pointercancel) no bloquea el tablero.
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
  browser = await launchBrowser({ width: 390, height: 844 });
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    server?.kill();
  }
});

/** Página con pantalla y toques de móvil. */
async function phonePage() {
  const page = await browser.newPage();
  await page.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  return page;
}

/** Centro de una casilla visible del tablero, en coordenadas de la ventana. */
const center = (page, square) =>
  page.eval(`(() => {
    const cell = [...document.querySelectorAll('[data-square="${square}"]')].find((e) => e.offsetParent !== null);
    const r = cell.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Empieza a arrastrar con el dedo desde `from` hacia `to`, en pasos, sin levantarlo. */
async function touchDragStart(page, from, to, steps = 10) {
  // Un dedo solo toca lo que se ve: el tablero se centra antes (y el desplazamiento no cuenta como fallo).
  await page.eval(`([...document.querySelectorAll('.tablero')].find((e) => e.offsetParent !== null).scrollIntoView({ block: "center" }), true)`);
  await pause(100);
  await page.eval(`(window.__scroll = 0, true)`);
  const a = await center(page, from);
  const b = await center(page, to);
  await page.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 0, x: a.x, y: a.y }] });
  for (let i = 1; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    await page.call("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ id: 0, x, y }] });
    await pause(16);
  }
}

async function touchDrag(page, from, to) {
  await touchDragStart(page, from, to);
  await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await pause(100);
}

async function mouseClick(page, square) {
  const { x, y } = await center(page, square);
  for (const type of ["mousePressed", "mouseReleased"]) await page.call("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await pause(50);
}

/** ¿Hay pieza en la casilla visible? */
const pieceOn = (page, square) =>
  page.eval(`(() => {
    const cell = [...document.querySelectorAll('[data-square="${square}"]')].find((e) => e.offsetParent !== null);
    return cell.querySelector('.pieza') !== null;
  })()`);

/** Cuenta los pointercancel y el desplazamiento de la página desde ahora. */
const watch = (page) =>
  page.eval(`(() => {
    window.__cancel = 0;
    window.__scroll = 0;
    document.addEventListener('pointercancel', () => window.__cancel++, true);
    window.addEventListener('scroll', () => window.__scroll++);
    return true;
  })()`);

let visits = 0;

/** Empieza una partida de dos jugadores desde cero (las pruebas comparten perfil y la partida se guarda). */
async function startTwoPlayers(page) {
  await page.goto(base + "/");
  await page.eval(`(localStorage.clear(), true)`);
  await page.goto(`${base}/?visita=${++visits}#/jugar`);
  await page.waitFor(`!document.getElementById('pantalla-ajustes').hidden`, { what: "pantalla de ajustes" });
  await page.eval(`(() => { document.getElementById('dos-jugadores').click(); return true; })()`);
  await page.waitFor(`!document.getElementById('pantalla-partida').hidden`, { what: "pantalla de partida" });
}

describe("arrastre con el dedo", () => {
  test("en la partida, arrastrar un peón lo mueve sin desplazar la página", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    await watch(page);
    await touchDrag(page, "e2", "e4");
    assert.equal(await pieceOn(page, "e4"), true, "el peón llega a e4");
    assert.equal(await pieceOn(page, "e2"), false);
    assert.deepEqual(await page.eval(`({ cancel: window.__cancel, scroll: window.__scroll })`), { cancel: 0, scroll: 0 });
    assert.deepEqual(page.errors, []);
  });

  test("con el dedo, la pieza sube sobre el contacto, deja una copia tenue y la etiqueta nombra la casilla de debajo", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    await touchDragStart(page, "e2", "e4");
    const state = await page.eval(`(() => {
      const cell = document.querySelector('#tablero [data-square="e2"]');
      const piece = cell.querySelector('.pieza:not(.pieza--origen)');
      return {
        transform: piece.style.transform,
        elevated: piece.classList.contains('pieza--elevada'),
        ghost: cell.querySelectorAll('.pieza--origen').length,
        chip: cell.querySelector('.arrastre__etiqueta')?.textContent,
        over: [...document.querySelectorAll('#tablero [data-bajo-dedo]')].map((e) => e.dataset.square),
      };
    })()`);
    assert.match(state.transform, /scale\(1\.5\)/);
    assert.equal(state.elevated, true);
    assert.equal(state.ghost, 1);
    assert.equal(state.chip, "e4");
    assert.deepEqual(state.over, ["e4"]);
    await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await pause(100);
    assert.equal(await pieceOn(page, "e4"), true, "el peón llega a e4");
    const rest = await page.eval(`document.querySelectorAll('#tablero .pieza--origen, #tablero .pieza--elevada, #tablero .arrastre__etiqueta, #tablero [data-bajo-dedo]').length`);
    assert.equal(rest, 0, "al soltar no queda nada del arrastre");
    assert.deepEqual(page.errors, []);
  });

  test("con el ratón, la pieza no se levanta ni se agranda", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    await page.eval(`([...document.querySelectorAll('.tablero')].find((e) => e.offsetParent !== null).scrollIntoView({ block: "center" }), true)`);
    await pause(100);
    const a = await center(page, "e2");
    const b = await center(page, "e4");
    await page.call("Input.dispatchMouseEvent", { type: "mousePressed", x: a.x, y: a.y, button: "left", clickCount: 1 });
    for (let i = 1; i <= 6; i++) {
      await page.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6, button: "left", buttons: 1 });
      await pause(16);
    }
    const state = await page.eval(`(() => {
      const cell = document.querySelector('#tablero [data-square="e2"]');
      const piece = cell.querySelector('.pieza');
      return { transform: piece.style.transform, extra: cell.querySelectorAll('.pieza--origen, .arrastre__etiqueta').length, elevated: piece.classList.contains('pieza--elevada') };
    })()`);
    assert.doesNotMatch(state.transform, /scale/);
    assert.equal(state.extra, 0);
    assert.equal(state.elevated, false);
    await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: b.x, y: b.y, button: "left", clickCount: 1 });
    await pause(100);
    assert.equal(await pieceOn(page, "e4"), true);
    assert.deepEqual(page.errors, []);
  });

  // El texto del estado cambia al elegir una pieza o al fallar una jugada: si creciera, el tablero se escaparía del dedo.
  for (const [name, width, height] of [["móvil", 390, 844], ["móvil estrecho", 320, 568], ["tablet", 820, 1180], ["apaisado", 844, 390], ["apaisado estrecho", 568, 320], ["escritorio", 1440, 900]]) {
    test(`elegir una pieza o fallar una jugada no mueve el tablero ni el coach: ${name}`, async () => {
      const page = await browser.newPage();
      await page.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 1000 });
      await startTwoPlayers(page);
      const tops = () => page.eval(`["tablero", "coach"].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY))`);
      const click = (square) => page.eval(`(() => { const c = document.querySelector('#tablero [data-square="${square}"]'); const r = c.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }; c.dispatchEvent(new PointerEvent('pointerdown', o)); c.dispatchEvent(new PointerEvent('pointerup', o)); return true; })()`);
      const before = await tops();
      await click("b1");
      assert.equal(await page.eval(`document.getElementById('estado-aviso').textContent`), "Caballo de b1 elegido. Puedes llevarlo a 2 casillas.");
      assert.deepEqual(await tops(), before, "con la pieza elegida");
      await click("b4");
      assert.equal(await page.eval(`document.getElementById('estado-aviso').textContent`), "Ese caballo no puede ir a b4.");
      assert.deepEqual(await tops(), before, "con el aviso de jugada no válida");
    });
  }

  test("en una lección, arrastrar la torre la mueve sin desplazar la página", async () => {
    const page = await phonePage();
    await page.goto(base + "/#/lecciones/el-tablero");
    await page.waitFor(`document.querySelector('#leccion-tablero [data-square="e2"] .pieza') !== null`, { what: "tablero de la lección" });
    await watch(page);
    await touchDrag(page, "e2", "e6");
    assert.deepEqual(await page.eval(`({ cancel: window.__cancel, scroll: window.__scroll })`), { cancel: 0, scroll: 0 });
    assert.equal(await pieceOn(page, "e6"), true, "la torre llega a e6");
    assert.deepEqual(page.errors, []);
  });

  test("los tableros que se juegan no seleccionan texto con una pulsación larga; el del repaso deja desplazar la página", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    const style = (id) =>
      page.eval(`(() => { const s = getComputedStyle(document.querySelector('#${id} .tablero__rejilla')); return { touch: s.touchAction, select: s.userSelect || s.webkitUserSelect }; })()`);
    assert.deepEqual(await style("tablero"), { touch: "none", select: "none" });
    assert.equal((await style("repaso-tablero")).touch, "auto");
    await page.goto(`${base}/?visita=${++visits}#/lecciones/el-tablero`);
    await page.waitFor(`document.querySelector('#leccion-tablero .tablero__rejilla') !== null`, { what: "tablero de la lección" });
    assert.deepEqual(await style("leccion-tablero"), { touch: "none", select: "none" });
  });

  test("un segundo dedo que roza el tablero no corta el arrastre", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    await touchDragStart(page, "e2", "e3");
    const b = await center(page, "e4");
    const thumb = await center(page, "a7");
    const e3 = await center(page, "e3");
    await page.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 0, x: e3.x, y: e3.y }, { id: 1, x: thumb.x, y: thumb.y }] });
    await page.call("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ id: 0, x: b.x, y: b.y }, { id: 1, x: thumb.x, y: thumb.y }] });
    await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await pause(100);
    assert.equal(await pieceOn(page, "e4"), true, "el peón llega a e4");
    assert.equal(await pieceOn(page, "e2"), false);
    assert.deepEqual(page.errors, []);
  });

  test("si el navegador no cierra un arrastre, el siguiente toque o clic no se pierde", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    // Simula Safari en iOS: el dedo arrastra el peón y el gesto se queda sin pointerup ni pointercancel.
    await touchDragStart(page, "e2", "e3");
    await mouseClick(page, "d2");
    await mouseClick(page, "d4");
    assert.equal(await pieceOn(page, "d4"), true, "el clic posterior juega d4");
    assert.equal(await pieceOn(page, "e2"), true, "el peón arrastrado vuelve a e2");
    assert.equal(
      await page.eval(`document.querySelector('#tablero [data-square="e2"] .pieza').style.transform`),
      "",
      "la pieza no se queda desplazada",
    );
    assert.deepEqual(page.errors, []);
  });

  test("un segundo dedo que roza el tablero con el primero quieto más de medio segundo no corta el arrastre", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    await touchDragStart(page, "e2", "e3");
    await pause(700); // el dedo que arrastra se queda quieto
    const e3 = await center(page, "e3");
    const thumb = await center(page, "a7");
    const b = await center(page, "e4");
    await page.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 0, x: e3.x, y: e3.y }, { id: 1, x: thumb.x, y: thumb.y }] });
    assert.equal(
      await page.eval(`document.querySelectorAll('#tablero .pieza--elevada:not(.pieza--origen)').length`),
      1,
      "la pieza sigue levantada tras el roce",
    );
    await page.call("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ id: 0, x: b.x, y: b.y }, { id: 1, x: thumb.x, y: thumb.y }] });
    await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await pause(100);
    assert.equal(await pieceOn(page, "e4"), true, "el peón llega a e4");
    assert.equal(await pieceOn(page, "e2"), false);
    assert.deepEqual(page.errors, []);
  });

  test("si el navegador pierde el dedo que arrastra mientras otro sigue apoyado, el tablero se recupera a los 3 s", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    // Para el tablero es igual un dedo perdido que uno que lleva más de 3 s quieto: no sabe nada de él. (Las
    // herramientas de Chrome solo saben levantar todos los dedos a la vez, así que aquí sigue apoyado.)
    await touchDragStart(page, "e2", "e3");
    await pause(3200);
    const e3 = await center(page, "e3");
    const d2 = await center(page, "d2");
    await page.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 0, x: e3.x, y: e3.y }, { id: 1, x: d2.x, y: d2.y }] });
    await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await pause(100);
    const d4 = await center(page, "d4");
    await page.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 0, x: d4.x, y: d4.y }] });
    await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await pause(100);
    assert.equal(await pieceOn(page, "d4"), true, "los toques siguientes juegan d4");
    assert.equal(await pieceOn(page, "e2"), true, "el peón arrastrado vuelve a e2");
    assert.deepEqual(page.errors, []);
  });

  test("si el navegador pierde un dedo sin avisar, el toque siguiente no se pierde", async () => {
    const page = await phonePage();
    await startTwoPlayers(page);
    await touchDragStart(page, "e2", "e3");
    // Simula Safari en iOS: el navegador da el dedo por levantado, pero el tablero no recibe ni pointerup,
    // ni pointercancel ni lostpointercapture.
    await page.eval(`(() => {
      const swallow = (e) => e.stopImmediatePropagation();
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) window.addEventListener(type, swallow, { capture: true });
      window.__restore = () => { for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) window.removeEventListener(type, swallow, { capture: true }); };
    })()`);
    await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.eval(`window.__restore()`);
    const d2 = await center(page, "d2");
    const d4 = await center(page, "d4");
    for (const sq of [d2, d4]) {
      await page.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 0, x: sq.x, y: sq.y }] });
      await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await pause(100);
    }
    assert.equal(await pieceOn(page, "d4"), true, "los toques siguientes juegan d4");
    assert.equal(await pieceOn(page, "e2"), true, "el peón arrastrado vuelve a e2");
    assert.equal(
      await page.eval(`document.querySelectorAll('#tablero .pieza--origen, #tablero .pieza--elevada, #tablero .arrastre__etiqueta').length`),
      0,
      "no queda rastro del arrastre perdido",
    );
    assert.deepEqual(page.errors, []);
  });
});
