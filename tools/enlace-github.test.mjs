// El enlace al repositorio (CAL-385) está en la navegación de la cabecera, es accesible y no rompe la CSP.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const html = readFileSync(join(root, "index.html"), "utf8");
const nav = /<nav class="nav"[^>]*>(.*?)<\/nav>/s.exec(html)?.[1] ?? "";
const link = /<a id="enlace-github"[^>]*>.*?<\/a>/s.exec(nav)?.[0] ?? "";

test("el enlace a GitHub va en la navegación principal, después de las secciones de la app", () => {
  assert.ok(link, "falta #enlace-github dentro de la navegación");
  assert.ok(nav.indexOf("enlace-github") > nav.indexOf("enlace-lecciones"));
  assert.match(link, /href="https:\/\/github\.com\/calvariotechlabs\/escaque"/);
});

test("se abre en una pestaña nueva sin dar acceso a la ventana de origen", () => {
  assert.match(link, /target="_blank"/);
  const rel = /rel="([^"]*)"/.exec(link)?.[1].split(/\s+/) ?? [];
  assert.ok(rel.includes("noopener") && rel.includes("noreferrer"));
});

test("tiene nombre accesible en español y avisa de la pestaña nueva", () => {
  assert.match(link, />GitHub<span class="solo-lector"> \(se abre en una pestaña nueva\)<\/span><\/a>$/);
});

test("sin imágenes ni recursos externos ni atributos style (CSP)", () => {
  assert.ok(!/<img\b|<use\b|xlink:href|<image\b|style=/.test(link));
});

test("la hoja de estilos define objetivo táctil de 44 px y foco visible", () => {
  const css = readFileSync(join(root, "src", "ui", "page.css"), "utf8");
  assert.match(css, /\.cabecera\{[^}]*align-items:stretch[^}]*height:max\(var\(--m\),48px\)/);
  assert.match(css, /:focus-visible\{[^}]*outline:/);
});
