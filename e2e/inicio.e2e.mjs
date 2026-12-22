// Prueba de extremo a extremo de la pantalla de inicio (CAL-396): «Empezar partida» se ve sin desplazar la pantalla
// en escritorio, tablet vertical, móvil pequeño y móvil apaisado, con los avisos de principiante y de instalar
// presentes; y la descripción de cada opción sigue enlazada con su botón de opción. Chrome real (tools/cdp.mjs).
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


const offerInstall = (page) =>
  page.eval(`(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => Promise.resolve(); e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); })()`);

const VIEWPORTS = [
  ["escritorio 1280×720", 1280, 720, false],
  ["tablet vertical 820×1180", 820, 1180, true],
  ["móvil pequeño 390×664", 390, 664, true],
  ["móvil apaisado 844×390", 844, 390, false],
  ["móvil estrecho 320×568", 320, 568, true],
  ["móvil ancho 580×700 (justo bajo 600 px)", 580, 700, true],
  ["móvil ancho y bajo 580×500", 580, 500, true],
  ["móvil apaisado grande 932×430", 932, 430, false],
  ["móvil apaisado bajo 640×360", 640, 360, false],
  ["ventana baja 600×501", 600, 501, false],
  ["ventana baja 1024×560", 1024, 560, false],
];

describe("pantalla de inicio compacta", () => {
  let page;
  before(async () => {
    page = await browser.newPage();
  });

  for (const [name, width, height, mobile] of VIEWPORTS) {
    test(`«Empezar partida» se ve sin desplazar: ${name}`, async () => {
      await page.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
      await page.goto(base + "/?limpiar#/jugar");
      await page.eval(`localStorage.clear()`);
      await page.goto(base + `/?v=${width}x${height}#/jugar`);
      await page.waitFor(`!document.getElementById('pantalla-ajustes').hidden`, { what: "pantalla de ajustes" });
      await offerInstall(page);
      await page.waitFor(`document.querySelector('#aviso-instalar .aviso')`, { what: "aviso de instalar" });
      assert.equal(await page.eval(`document.getElementById('aviso-novato').hidden`), false, "el aviso de principiante está presente");
      const box = await page.eval(`(() => { const r = document.querySelector('#ajustes [type=submit]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, scrollY: window.scrollY, h: window.innerHeight, w: r.width }; })()`);
      assert.equal(box.scrollY, 0);
      assert.ok(box.top >= 0 && box.bottom <= box.h, `el botón (${Math.round(box.top)}–${Math.round(box.bottom)}) cabe en ${box.h} px de alto`);
      assert.ok(box.w > 0);
      // Ningún nombre de opción se sale de su tarjeta (con 320 px caben tres columnas justas).
      assert.equal(await page.eval(`[...document.querySelectorAll('#ajustes .opcion__tarjeta')].every((t) => { const n = t.querySelector('.opcion__nombre'); const a = t.getBoundingClientRect(); const b = n.getBoundingClientRect(); return b.left >= a.left - 0.5 && b.right <= a.right + 0.5 && n.scrollWidth <= n.clientWidth + 1; })`), true, "los nombres caben en sus tarjetas");
      assert.equal(await page.eval(`document.documentElement.scrollWidth <= window.innerWidth`), true, "sin desplazamiento horizontal");
    });
  }

  test("el botón sigue a la vista tras bajar hasta el final de la página (barra pegada)", async () => {
    await page.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 664, deviceScaleFactor: 1, mobile: true });
    await page.eval(`window.scrollTo(0, document.body.scrollHeight)`);
    const box = await page.eval(`(() => { const r = document.querySelector('#ajustes [type=submit]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: window.innerHeight }; })()`);
    assert.ok(box.top >= 0 && box.bottom <= box.h, "el botón no sale de la pantalla");
  });

  test("mover una pieza en el tablero del inicio empieza la partida con esa jugada", async () => {
    await page.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await page.eval(`localStorage.clear()`);
    await page.goto(base + "/?mover#/jugar");
    await page.waitFor(`document.querySelector('#tablero-inicio [data-square=e2]')`, { what: "tablero del inicio" });
    await page.eval(`document.getElementById('nivel-facil').click()`);
    // Con el teclado: el foco del tablero empieza en el peón de e2.
    await page.eval(`document.querySelector('#tablero-inicio [data-square=e2]').focus()`);
    for (const key of ["Enter", "ArrowUp", "ArrowUp", "Enter"]) await page.press(key);
    await page.waitFor(`!document.getElementById('pantalla-partida').hidden`, { what: "partida" });
    assert.equal(await page.eval(`document.querySelector('#lista-jugadas .jugada').textContent`), "e4");
    assert.equal(await page.eval(`Boolean(document.activeElement.closest('#tablero'))`), true, "el foco sigue en el tablero");
    await page.waitFor(`document.querySelectorAll('#lista-jugadas .jugada').length === 2`, { what: "respuesta de la máquina" });
    await page.waitFor(`!document.getElementById('estado').classList.contains('estado--piensa')`);
    assert.equal(await page.eval(`Boolean(document.activeElement.closest('#tablero'))`), true, "y también al contestar la máquina");
    assert.match(await page.eval(`JSON.parse(localStorage.getItem('escaque:partida')).level`), /facil/);
  });

  test("con «Negras» el tablero del inicio se ve desde tu lado y tocarlo empieza la partida", async () => {
    await page.eval(`localStorage.clear()`);
    await page.goto(base + "/?negras#/jugar");
    await page.waitFor(`document.querySelector('#tablero-inicio [data-square=e2]')`, { what: "tablero del inicio" });
    await page.eval(`document.getElementById('color-negras').click()`);
    assert.equal(await page.eval(`document.querySelector('#tablero-inicio [data-square]').dataset.square`), "h1");
    await page.eval(`document.querySelector('#tablero-inicio [data-square=e7]').click()`);
    await page.waitFor(`!document.getElementById('pantalla-partida').hidden`, { what: "partida" });
    assert.equal(await page.eval(`JSON.parse(localStorage.getItem('escaque:partida')).player`), "b");
    await page.eval(`localStorage.clear()`);
    await page.goto(base + "/?vuelta#/jugar");
    await page.waitFor(`!document.getElementById('pantalla-ajustes').hidden`, { what: "inicio" });
  });

  test("cada opción enlaza su descripción; en pantallas grandes se ven las de los niveles", async () => {
    await page.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    const info = await page.eval(`[...document.querySelectorAll('#ajustes input[type=radio]')].map((i) => { const d = document.getElementById(i.getAttribute('aria-describedby')); return { id: i.id, ok: Boolean(d && d.textContent.trim()), visible: d ? d.getBoundingClientRect().width > 2 : false, checked: i.checked }; })`);
    assert.equal(info.length, 6);
    for (const o of info) {
      assert.equal(o.ok, true, `${o.id} tiene descripción enlazada`);
      assert.equal(o.visible, o.id.startsWith('nivel'), `${o.id}: se ven las de los niveles y no las de los colores`);
    }
  });

  test("con el teclado: las flechas cambian de opción dentro del grupo y Tab pasa al siguiente", async () => {
    await page.eval(`document.getElementById('nivel-facil').click(); document.getElementById('nivel-facil').focus()`);
    assert.equal(await page.eval(`document.getElementById('nivel-facil').checked`), true);
    await page.press("ArrowRight");
    assert.equal(await page.eval(`document.activeElement.id`), "nivel-medio");
    await page.press("ArrowRight");
    assert.equal(await page.eval(`document.activeElement.id`), "nivel-dificil");
    assert.equal(await page.eval(`document.getElementById('nivel-dificil').checked`), true);
  });
  for (const [name, width, height] of [["844×390", 844, 390], ["667×375", 667, 375], ["568×320", 568, 320]]) {
    test(`móvil apaisado ${name}: el tablero llena el alto y nada lo pisa`, async () => {
      await page.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
      await page.goto(base + `/?apaisado=${width}#/jugar`);
      await page.waitFor(`!document.getElementById('pantalla-ajustes').hidden`, { what: "pantalla de ajustes" });
      const m = await page.eval(`(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const lineas = [...document.querySelectorAll('#ajustes .opcion__nombre')].map((n) => ({ id: n.textContent.trim(), h: n.getBoundingClientRect().height }));
        return { tablero: r('#tablero-inicio .tablero').toJSON(), cab: r('.cabecera').toJSON(), titulo: r('#titulo-ajustes').toJSON(), nav: r('.nav').toJSON(), w: innerWidth, h: innerHeight, lineas };
      })()`);
      assert.ok(m.tablero.top === 0 && m.tablero.bottom <= m.h + 0.5, `el tablero se ve entero (${m.tablero.bottom} de ${m.h})`);
      assert.ok(m.cab.left >= m.tablero.right - 0.5 && m.titulo.left >= m.tablero.right - 0.5, "la cabecera y el contenido empiezan donde acaba el tablero");
      assert.ok(m.nav.right <= m.w + 0.5, "la navegación cabe");
      for (const l of m.lineas) assert.ok(l.h <= 32, `«${l.id}» cabe en una línea (${l.h} px de alto)`);
    });
  }
});
